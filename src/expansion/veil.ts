export const GATES = [0, 1, 2, 3] as const;
export const LANES = [0, 1, 2] as const;
export const VEIL_LEGS = 6;
export type Gate = (typeof GATES)[number];
export type Lane = (typeof LANES)[number];
export type Player = 0 | 1;
export type Route = readonly [Lane, Lane, Lane, Lane];
export type Signal = Readonly<{ gate: Gate; lane: Lane }>;
export type TrapPair = readonly [Signal, Signal];
type Leg = Readonly<{ leg: number; runner: Player; scores: readonly [number, number] }>;
type Veil = Leg & (
  | { phase: 'plan' }
  | { phase: 'watch'; route: Route; signal: Signal }
  | { phase: 'reveal'; route: Route; signal: Signal; traps: TrapPair; caught: boolean }
  | { phase: 'finished'; winner: Player | null }
);

export const otherPlayer = (player: Player): Player => player === 0 ? 1 : 0;
export const newVeil = (): Veil => ({ phase: 'plan', leg: 0, runner: 0, scores: [0, 0] });
const onBoard = ({ gate, lane }: Signal) => GATES.includes(gate) && LANES.includes(lane);

export function lockRoute(state: Veil, route: Route, signal: Signal): Veil {
  if (state.phase !== 'plan' || !onBoard(signal) || route.length !== GATES.length ||
      !GATES.every((gate) => LANES.includes(route[gate]) && (gate === 0 || Math.abs(route[gate] - route[gate - 1]) <= 1)) ||
      route[signal.gate] !== signal.lane) return state;
  return { ...state, phase: 'watch', route: [...route], signal: { ...signal } };
}

export function lockTraps(state: Veil, traps: TrapPair): Veil {
  if (state.phase !== 'watch' || traps.length !== 2 || traps[0].gate === traps[1].gate ||
      traps.some((trap) => !onBoard(trap) || trap.gate === state.signal.gate)) return state;
  const caught = traps.some(({ gate, lane }) => state.route[gate] === lane);
  const scores: [number, number] = [...state.scores];
  scores[caught ? otherPlayer(state.runner) : state.runner] += caught ? 1 : 2;
  return { ...state, phase: 'reveal', traps: [{ ...traps[0] }, { ...traps[1] }], caught, scores };
}

export function advanceVeil(state: Veil): Veil {
  if (state.phase !== 'reveal') return state;
  const { leg, scores, runner } = state;
  if (leg + 1 < VEIL_LEGS) return { phase: 'plan', leg: leg + 1, runner: otherPlayer(runner), scores };
  const winner = scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1;
  return { phase: 'finished', leg, runner, scores, winner };
}
