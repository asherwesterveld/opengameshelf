export const ORBIT_ROWS = [0, 1, 2, 3] as const;
export type OrbitRow = (typeof ORBIT_ROWS)[number];
type Four<T> = readonly [T, T, T, T];
type Challenge = Readonly<{ level: number; name: string; sky: Four<string>; rows: Four<number>; moons: number }>;

// Each challenge has one solution, verified exhaustively by orbit.test.ts.
export const ORBITS = [
  { level: 1, name: 'Firefin', sky: ['**m*m', 'm*m*m', '**.*.', '*mm**'], rows: [2, 1, 1, 1], moons: 1 },
  { level: 2, name: 'Lantern Kite', sky: ['m*m*m', '**m.*', '***mm', 'mm*m*'], rows: [1, 2, 1, 1], moons: 3 },
  { level: 3, name: 'Copper Heron', sky: ['m*m.*m', '**mmm*', 'mm****', 'm*m*m*'], rows: [2, 1, 2, 1], moons: 2 },
  { level: 4, name: 'Ghost Sail', sky: ['*mm**m', '**m*m*', 'm*.***', '**.**m'], rows: [1, 2, 2, 1], moons: 1 },
] as const satisfies readonly [Challenge, ...Challenge[]];

export const orbitLevel = (level?: number): Challenge => ORBITS.find((challenge) => challenge.level === level) ?? ORBITS[0];
type Orbit = Readonly<{ challenge: Challenge; path: readonly (OrbitRow | null)[]; solved: boolean; checked: boolean; checks: number }>;
export const newOrbit = (challenge: Challenge): Orbit => ({ challenge, path: Array.from({ length: challenge.sky[0].length }, () => null), solved: false, checked: false, checks: 0 });

export function markStar(state: Orbit, row: OrbitRow, column: number): Orbit {
  if (state.solved || !ORBIT_ROWS.includes(row) || !Number.isInteger(column) || column < 0 || column >= state.path.length || state.challenge.sky[row][column] === '.') return state;
  const path = [...state.path];
  path[column] = path[column] === row ? null : row;
  return { ...state, path, checked: false };
}

export function inspectOrbit({ path, challenge }: Orbit) {
  const rowCounts: [number, number, number, number] = [0, 0, 0, 0];
  const broken: number[] = [];
  let moons = 0, filled = 0;
  path.forEach((row, column) => {
    if (row === null) return;
    rowCounts[row]++;
    filled++;
    if (challenge.sky[row][column] === 'm') moons++;
    const prev = path[column - 1];
    if (column > 0 && prev !== null && Math.abs(row - prev) > 1) broken.push(column);
  });
  return { rowCounts, moons, broken, filled };
}

export function checkOrbit(state: Orbit): Orbit {
  if (state.solved || state.checked) return state;
  const { moons, rowCounts, broken, filled } = inspectOrbit(state);
  if (filled !== state.path.length) return state;
  const solved = broken.length === 0 && moons === state.challenge.moons && ORBIT_ROWS.every((row) => rowCounts[row] === state.challenge.rows[row]);
  return { ...state, solved, checked: true, checks: state.checks + 1 };
}
