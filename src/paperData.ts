export const puzzles = [
  [0, 4, 8],
  [0, 2, 4, 7],
  [1, 3, 5, 6, 8],
  [0, 3, 6, 8, 14],
  [1, 2, 7, 8, 10, 13],
  [0, 4, 5, 7, 10, 12, 15],
];
export function picker(seed: number) {
  let state = seed;
  return function pick(n: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  };
}
