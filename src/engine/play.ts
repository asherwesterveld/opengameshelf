import { match } from "./games";
import { GAME_REGISTRY, getGame } from "../games/registry";
// A tiny public-information rules contract: one digit per action, no DOM, clock or network.
type State = { board: number[]; totals: number[] };
type Rule = {
  bank?: boolean;
  name: string;
  description: string;
  start: number[];
  options: (s: State) => string[];
  move: (s: State, n: number, p: number) => void;
};
export const rules: Record<string, Rule> = {
  pebbles: {
    bank: true,
    name: getGame("pebbles")!.title,
    description:
      "Take any number of stones from one bank. Take the last stone to win.",
    start: [1, 2, 3],
    options: ({ board }) =>
      board.flatMap((size, i) =>
        Array.from({ length: i + 1 }, (_, j) =>
          j < size ? `Bank ${i + 1} · take ${j + 1}` : "",
        ),
      ),
    move: ({ board, totals }, n, p) => {
      const row = n < 1 ? 0 : n < 3 ? 1 : 2;
      board[row] -= n - [0, 1, 3][row] + 1;
      if (board.every((x) => !x)) totals[p] = 1;
    },
  },
  edges: {
    name: getGame("edges")!.title,
    description:
      "Take a card from either end. The highest total after eight picks wins.",
    start: [2, 7, 8, 1, 3, 6, 5, 4],
    options: ({ board: b }) =>
      b.length
        ? [`Left · ${b[0]}`, b.length > 1 ? `Right · ${b[b.length - 1]}` : ""]
        : [],
    move: ({ board, totals }, n, p) => {
      totals[p] += (n ? board.pop() : board.shift())!;
    },
  },
};
export function play(id: string, log: string, seats = 2) {
  if (id === "race" || id === "dice")
    return { ...match(id, log, seats), winner: 0 };
  if (
    !Object.hasOwn(rules, id) ||
    seats !== 2 ||
    typeof log !== "string" ||
    log.length > 32 ||
    /[^0-6]/.test(log)
  )
    throw Error("Invalid match");
  const rule = rules[id],
    state = { board: [...rule.start], totals: [0, 0] };
  for (let i = 0; i < log.length; i++) {
    const n = Number(log[i]);
    if (!rule.options(state)[n]) throw Error("Illegal action");
    rule.move(state, n, i % 2);
  }
  const options = rule.options(state),
    done = !options.some(Boolean),
    [a, b] = state.totals;
  return {
    ...state,
    options,
    turn: log.length,
    done,
    winner: !done || a === b ? 0 : a > b ? 1 : 2,
  };
}
export const modes = {
  all: "All",
  solo: "Solo",
  local: "Pass & play",
  live: "Live",
  mail: "By message",
};
export function available(
  actionOrId: string,
  mode: string,
  count: number,
  native = false,
) {
  const g = GAME_REGISTRY.find(
    (entry) => entry.action === actionOrId || entry.id === actionOrId,
  );
  if (!g) return false;
  switch (mode) {
    case "all":
      return (
        count === 0 ||
        g.seats.includes(count) ||
        (g.launchModes.includes("solo") && count === 1)
      );
    case "solo":
      return g.launchModes.includes("solo") && (count === 0 || count === 1);
    case "local":
      return (
        g.launchModes.includes("local") &&
        (count === 0 || g.seats.includes(count))
      );
    case "mail":
      return (
        g.launchModes.includes("mail") &&
        !(native && g.id === "duel") &&
        (count === 0 ||
          (g.seats.includes(count) && (g.id !== "cornerstone" || count === 2)))
      );
    case "live":
      return (
        g.launchModes.includes("live") &&
        (count === 0 || g.seats.includes(count))
      );
    case "ble":
      return (
        native &&
        g.launchModes.includes("live") &&
        (count === 0 || g.seats.includes(count))
      );
    default:
      return false;
  }
}
const span = 86400000;
export function daily(time = Date.now()) {
  const day = Math.floor(time / span);
  return {
    day,
    date: new Date(time).toISOString().slice(0, 10),
    id: day % 2 ? "sonar" : "draft",
    seed: 1 + (Math.floor(day / 2) % 256),
  };
}
type Streak = { day: number; streak: number; best: number };
export function record(last: Streak | null, day: number) {
  if (last && last.day >= day) return last;
  const streak = last && last.day === day - 1 ? last.streak + 1 : 1;
  return { day, streak, best: Math.max(last?.best || 0, streak) };
}
