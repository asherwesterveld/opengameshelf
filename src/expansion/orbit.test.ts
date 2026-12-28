import { describe, expect, it } from 'vitest';
import { ORBITS, orbitLevel, newOrbit, markStar, inspectOrbit, checkOrbit, type OrbitRow } from './orbit';

const answers: readonly (readonly OrbitRow[])[] = [[0, 0, 1, 2, 3], [0, 1, 1, 2, 3], [0, 0, 1, 2, 2, 3], [0, 1, 1, 2, 3, 2]];

describe('Orbit Lines', () => {
  it('uses challenge 1 for missing or invalid route numbers', () => {
    for (const n of [undefined, 0, 5, 1.5, NaN]) expect(orbitLevel(n)).toBe(ORBITS[0]);
    expect(orbitLevel(4)).toBe(ORBITS[3]);
  });

  it('marks, replaces and clears stars, but not empty or out-of-bounds cells', () => {
    const start = newOrbit(ORBITS[0]);
    expect(markStar(start, 2, 2)).toBe(start);
    expect(markStar(start, 0, -1)).toBe(start);
    const first = markStar(start, 0, 0);
    expect(first.path[0]).toBe(0);
    const replace = markStar(first, 1, 0);
    expect(replace.path[0]).toBe(1);
    expect(markStar(replace, 1, 0).path[0]).toBeNull();
  });

  it('does not count incomplete checks; diagnoses completed but invalid paths', () => {
    const start = newOrbit(ORBITS[0]);
    expect(checkOrbit(start)).toBe(start);
    const wrong = ([3, 0, 1, 2, 0] as const).reduce((state, row, column) => markStar(state, row, column), start);
    expect(inspectOrbit(wrong)).toMatchObject({ rowCounts: [2, 1, 1, 1], moons: 2, broken: [1, 4], filled: 5 });
    const checked = checkOrbit(wrong);
    expect(checked).toMatchObject({ solved: false, checks: 1, checked: true });
    expect(checkOrbit(checked)).toBe(checked);
    expect(markStar(checked, 1, 0)).toMatchObject({ checked: false, checks: 1 });
  });

  it.each(answers.map((answer, index) => ({ level: index + 1, answer })))('challenge $level has exactly one solution', ({ level, answer }) => {
    const challenge = orbitLevel(level);
    expect(challenge.level).toBe(level);
    expect(challenge.sky.every((row) => row.length === answer.length)).toBe(true);
    const solutions: (readonly (OrbitRow | null)[])[] = [];
    function search(state: ReturnType<typeof newOrbit>, column: number) {
      if (column === state.path.length) {
        if (checkOrbit(state).solved) solutions.push(state.path);
        return;
      }
      for (const row of [0, 1, 2, 3] as const) {
        const choice = markStar(state, row, column);
        if (choice !== state) search(choice, column + 1);
      }
    }
    search(newOrbit(challenge), 0);
    expect(solutions).toEqual([answer]);
    const solved = checkOrbit(answer.reduce((state, row, column) => markStar(state, row, column), newOrbit(challenge)));
    expect(solved).toMatchObject({ solved: true, checks: 1 });
    expect(markStar(solved, answer[0], 0)).toBe(solved);
    expect(checkOrbit(solved)).toBe(solved);
  });
});
