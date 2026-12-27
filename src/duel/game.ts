// A round is always two commitments, then the corresponding two openings.
export type Log = { id: string; m: string[] };
export const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
export const random = (length: number) =>
  encode(crypto.getRandomValues(new Uint8Array(length)));
export const fresh = (): Log => ({ id: random(16), m: [] });
const prizes = [2, 3, 2];
const invalid = () => {
  throw Error("Invalid tide ledger");
};
async function digest(id: string, index: number, secret: string) {
  const bytes = new TextEncoder().encode(
    JSON.stringify(["d1", id, index, secret]),
  );
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
export async function replay(raw: unknown) {
  const log = raw as Log;
  if (
    !log ||
    typeof log.id !== "string" ||
    !/^[A-Za-z0-9_-]{22}$/.test(log.id) ||
    !Array.isArray(log.m) ||
    log.m.length > 12 ||
    Object.keys(log).length !== 2
  )
    invalid();
  const coins = [6, 6],
    scores = [0, 0],
    rounds: { a: number; b: number; pot: number }[] = [];
  let pot = prizes[0];
  for (const [i, value] of log.m.entries()) {
    if (typeof value !== "string") invalid();
    if (i % 4 < 2) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(value)) invalid();
      continue;
    }
    if (
      !/^[0-4][A-Za-z0-9_-]{22}$/.test(value) ||
      +value[0] > coins[i % 2] ||
      (await digest(log.id, i - 2, value)) !== log.m[i - 2]
    )
      invalid();
    if (i % 4 === 3) {
      const a = +log.m[i - 1][0],
        b = +value[0];
      coins[0] -= a;
      coins[1] -= b;
      rounds.push({ a, b, pot });
      if (a !== b) {
        scores[a > b ? 0 : 1] += pot;
        pot = 0;
      }
      pot += prizes[rounds.length] ?? 0;
    }
  }
  return {
    log,
    coins,
    scores,
    rounds,
    pot,
    done: rounds.length === 3,
    player: log.m.length % 2,
    phase: log.m.length % 4,
  };
}
export async function seal(log: Log, bid: number) {
  const { done, phase, player, coins } = await replay(log);
  if (
    done ||
    phase >= 2 ||
    !Number.isInteger(bid) ||
    bid < 0 ||
    bid > Math.min(4, coins[player])
  )
    invalid();
  const secret = String(bid) + random(16);
  const hash = await digest(log.id, log.m.length, secret);
  return { secret, next: { id: log.id, m: [...log.m, hash] } };
}
export async function extend(previous: Log, raw: unknown, sender: number) {
  const state = await replay(raw),
    { id, m } = state.log;
  if (
    id !== previous.id ||
    sender === state.player ||
    m.length !== previous.m.length + 1 ||
    previous.m.some((v, i) => v !== m[i])
  )
    invalid();
  return state;
}
