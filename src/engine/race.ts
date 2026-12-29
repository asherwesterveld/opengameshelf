import { move } from "./games";
export function center(n: number) {
  if (!n) return [50, 598];
  const row = Math.floor((n - 1) / 6),
    col = (n - 1) % 6;
  return [50 + 100 * (row % 2 ? 5 - col : col), 550 - 100 * row];
}
export function journey(start: number, die: number) {
  const end = move(start, die);
  const steps = Array.from(
    { length: die },
    (_, i) => 36 - Math.abs(36 - start - i - 1),
  );
  return { steps, land: steps[die - 1], end, bounced: start + die > 36 };
}
