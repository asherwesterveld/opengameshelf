import { describe, expect, it } from 'vitest';
import { newVeil, lockRoute, lockTraps, advanceVeil, type Route, type Signal, type TrapPair } from './veil';

const route: Route = [0, 1, 2, 1];
const signal: Signal = { gate: 1, lane: 1 };
const miss: TrapPair = [{ gate: 0, lane: 1 }, { gate: 2, lane: 0 }];
const hit: TrapPair = [{ gate: 0, lane: 0 }, { gate: 2, lane: 2 }];

describe('Veil Run', () => {
  it('rejects jumps, false signals, unknown lanes and off-board signals', () => {
    const start = newVeil();
    expect(lockRoute(start, [0, 2, 2, 1], signal)).toBe(start);
    expect(lockRoute(start, route, { gate: 1, lane: 2 })).toBe(start);
    expect(lockRoute(start, [0, 1, 3, 2] as unknown as Route, signal)).toBe(start);
    expect(lockRoute(start, route, { gate: 4, lane: 1 } as unknown as Signal)).toBe(start);
  });

  it('requires two traps in distinct unlit gates', () => {
    const start = newVeil();
    expect(lockTraps(start, hit)).toBe(start);
    const watch = lockRoute(start, route, signal);
    expect(watch.phase).toBe('watch');
    expect(advanceVeil(watch)).toBe(watch);
    expect(lockRoute(watch, route, signal)).toBe(watch);
    expect(lockTraps(watch, [miss[0], miss[0]])).toBe(watch);
    expect(lockTraps(watch, [signal, miss[0]])).toBe(watch);
    expect(lockTraps(watch, [{ gate: -1, lane: 0 } as unknown as Signal, miss[1]])).toBe(watch);
  });

  it('scores one point per interception, regardless of number of hits', () => {
    const reveal = lockTraps(lockRoute(newVeil(), route, signal), hit);
    expect(reveal).toMatchObject({ phase: 'reveal', scores: [0, 1], caught: true });
    expect(lockTraps(reveal, miss)).toBe(reveal);
  });

  it('alternates the runner and ends after six legs with a winner', () => {
    let state = newVeil();
    for (let leg = 0; leg < 6; leg++) {
      expect(state).toMatchObject({ phase: 'plan', runner: leg % 2, leg });
      const reveal = lockTraps(lockRoute(state, route, signal), leg % 2 ? hit : miss);
      expect(reveal.phase).toBe('reveal');
      state = advanceVeil(reveal);
    }
    expect(state).toMatchObject({ phase: 'finished', scores: [9, 0], winner: 0 });
    expect(advanceVeil(state)).toBe(state);
    expect(lockRoute(state, route, signal)).toBe(state);
    expect(lockTraps(state, hit)).toBe(state);
  });

  it('declares a draw when both players escape every time', () => {
    let state = newVeil();
    for (let leg = 0; leg < 6; leg++) state = advanceVeil(lockTraps(lockRoute(state, route, signal), miss));
    expect(state).toMatchObject({ phase: 'finished', scores: [6, 6], winner: null });
  });
});
