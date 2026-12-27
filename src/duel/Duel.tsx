import { useEffect, useRef, useState } from "react";
import { fresh, random, replay, seal, extend, type Log } from "./game";
import { pack, receive, unpack } from "./mail";

type Props = {
  mode: "local" | "mail" | "live";
  host?: boolean;
  channel?: RTCDataChannel;
  fragment?: string;
};
type State = Awaited<ReturnType<typeof replay>>;
type Receipt = { log: Log; secret?: string };
const slot = (id: string) => "ogs:tide:d1:" + id;
import { shareBase } from "../platform";
const url = (fragment: string) => shareBase() + "#" + fragment;

export default function Duel({ mode, host, channel, fragment }: Props) {
  const local = mode === "local",
    mail = mode === "mail",
    live = mode === "live";
  const [state, setState] = useState<State>(),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [key, setKey] = useState(() => (mail && !fragment ? random(32) : "")),
    [out, setOut] = useState("");
  const secrets = useRef<string[]>([]),
    active = useRef(false),
    current = useRef<State | undefined>(undefined);
  function update(next: State) {
    current.current = next;
    setState(next);
    setReady(false);
  }
  useEffect(() => {
    active.current = true;
    let cancelled = false,
      receiving = false,
      failed = false;
    if (!fragment && (!live || host))
      replay(fresh()).then((s) => {
        if (!cancelled) update(s);
      });
    if (live && channel)
      channel.onmessage = async ({ data }) => {
        try {
          if (receiving || typeof data !== "string" || data.length > 1200)
            throw Error();
          receiving = true;
          const raw = JSON.parse(data),
            prev = current.current?.log;
          if (!prev && host) throw Error();
          const next = await extend(
            prev ?? { id: raw.id, m: [] },
            raw,
            host ? 1 : 0,
          );
          if (!cancelled && !failed) update(next);
        } catch {
          failed = true;
          if (!cancelled)
            setError("Unexpected move. Leave this table and start again.");
        } finally {
          receiving = false;
        }
      };
    return () => {
      active.current = false;
      cancelled = true;
      if (channel) channel.onmessage = null;
    };
  }, [live, channel, host, fragment]);
  async function unlock() {
    setBusy(true);
    setError("");
    try {
      const incoming = await unpack(fragment!, key);
      const saved: Receipt | null = JSON.parse(
        localStorage.getItem(slot(incoming.log.id)) ?? "null",
      );
      const action = await receive(incoming.log, saved?.log ?? null);
      if (saved && action === "resend") {
        update(await replay(saved.log));
        setOut(url(await pack(saved.log, key)));
      } else {
        if (incoming.phase >= 2) {
          if (!saved?.secret) throw Error();
          secrets.current[incoming.player] = saved.secret;
        }
        update(incoming);
      }
    } catch {
      setError(
        "Cannot open this turn. Check the key, latest link and original browser. Missing private bids cannot be recovered.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function act(bid?: number) {
    if (!state || busy || out || state.done) return;
    setBusy(true);
    setError("");
    const { player, log } = state;
    try {
      let next: Log, secret: string | undefined;
      if (bid !== undefined) {
        const locked = await seal(log, bid);
        next = locked.next;
        secret = locked.secret;
      } else
        next = {
          id: log.id,
          m: log.m.concat(local ? secrets.current : [secrets.current[player]]),
        };
      const checked = await replay(next);
      const message = mail ? await pack(next, key) : "";
      if (!active.current) return;
      if (mail) {
        const name = slot(log.id),
          saved: Receipt | null = JSON.parse(
            localStorage.getItem(name) ?? "null",
          );
        if (!log.m.length) {
          if (fragment || saved) throw Error();
        } else if ((await receive(log, saved?.log ?? null)) !== "play")
          throw Error();
        if (!active.current) return;
        localStorage.setItem(name, JSON.stringify({ log: next, secret }));
        setOut(url(message));
      }
      if (live) {
        if (channel?.readyState !== "open") throw Error();
        channel.send(JSON.stringify(next));
      }
      if (secret) secrets.current[player] = secret;
      else secrets.current = [];
      update(checked);
    } catch {
      setError(
        mail
          ? "Cannot send. Check browser storage and reopen the latest turn."
          : "Cannot verify or send this move. Restart from the shelf.",
      );
    } finally {
      setBusy(false);
    }
  }
  const waiting = live && state?.player !== (host ? 0 : 1);
  return (
    <div className="play">
      <small>
        {local
          ? "Pass & play"
          : live
            ? "Live nearby · Player " + (host ? 1 : 2)
            : "By message · encrypted"}
      </small>
      <h2>Tide Vault</h2>
      <p>
        Six pearls each. Secretly bid 0–4 per tide. Both pay; high bid takes the
        stars (2, 3, 2). Ties carry forward; the last tie washes away. Most
        stars wins, equal scores draw.
      </p>
      <p>
        Friendly play only. Both bids lock before either opens. Players can
        still abandon a round.
      </p>
      {mail && (
        <>
          <p>
            Send the key separately once. Use the same browser throughout:
            clearing its storage loses pending bids. Exchange a link after every
            lock and reveal, including the final result.
          </p>
          <label>
            Shared key
            <input
              id="key"
              autoComplete="off"
              spellCheck={false}
              style={{ width: "100%", boxSizing: "border-box" }}
              value={key}
              readOnly={!fragment || !!state}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setKey(e.target.value.trim())}
            />
          </label>
          {fragment && !state && (
            <button id="unlock" disabled={busy} onClick={unlock}>
              Open turn
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {live && !state && !host && (
        <p role="status">Waiting for Player 1 to lock a bid…</p>
      )}
      {state && (
        <>
          <div className="row">
            {state.scores.map((score, i) => (
              <strong key={i}>
                P{i + 1} · {score} ★ · {state.coins[i]} pearls
              </strong>
            ))}
          </div>
          {state.rounds.map(({ a, b, pot }, i) => (
            <p key={i}>
              Tide {i + 1} · P1 bid {a} / P2 bid {b} ·{" "}
              {a === b ? "Tie" : `P${a > b ? 1 : 2} +${pot} ★`}
            </p>
          ))}
          {state.done ? (
            <>
              <h3 id="duelResult" role="status">
                {state.scores[0] === state.scores[1]
                  ? "Draw"
                  : `Player ${state.scores[0] > state.scores[1] ? 1 : 2} wins!`}
              </h3>
              {local && (
                <button
                  id="again"
                  onClick={async () => update(await replay(fresh()))}
                >
                  Play again
                </button>
              )}
            </>
          ) : (
            <>
              <h3>
                Tide {state.rounds.length + 1} / 3 · {state.pot} ★
              </h3>
              {!out &&
                !error &&
                (waiting ? (
                  <p role="status">
                    Waiting for Player {state.player + 1} to{" "}
                    {state.phase < 2 ? "lock" : "reveal"}…
                  </p>
                ) : state.phase >= 2 ? (
                  <button
                    id={local ? "both" : "reveal"}
                    disabled={busy}
                    onClick={() => act()}
                  >
                    {local
                      ? "Both ready · open bids"
                      : `Player ${state.player + 1} · reveal locked bid`}
                  </button>
                ) : local && !ready ? (
                  <>
                    <p role="status">
                      Pass to Player {state.player + 1}. Other player, look
                      away.
                    </p>
                    <button
                      id="ready"
                      disabled={busy}
                      onClick={() => setReady(true)}
                    >
                      I’m Player {state.player + 1} · ready
                    </button>
                  </>
                ) : (
                  <>
                    <p>Player {state.player + 1} · tap to lock your bid</p>
                    <div className="row">
                      {Array.from(
                        { length: 1 + Math.min(4, state.coins[state.player]) },
                        (_, n) => (
                          <button
                            key={n}
                            id={"bid" + n}
                            style={{ minWidth: 44, minHeight: 44 }}
                            disabled={busy}
                            onClick={() => act(n)}
                          >
                            {n}
                          </button>
                        ),
                      )}
                    </div>
                  </>
                ))}
            </>
          )}
          {out && (
            <label>
              Send {state.done ? "the result" : "this turn"} to Player{" "}
              {state.player + 1}
              <textarea
                style={{ width: "100%", boxSizing: "border-box" }}
                id="out"
                value={out}
                readOnly
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
        </>
      )}
    </div>
  );
}
