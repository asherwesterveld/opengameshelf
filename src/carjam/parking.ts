import type { Board } from "./engine/types";
export const slot = "ogs:carjam:parked:v1";
export type Parked = {
  code: string;
  log: string;
  hints: number;
  peek: boolean;
};
export function parked(): Parked | null {
  try {
    const s = JSON.parse(localStorage.getItem(slot) || "null");
    return s &&
      typeof s.code === "string" &&
      /^[A-Z0-9-]{1,52}$/.test(s.code) &&
      typeof s.log === "string" &&
      s.log.length <= 4096 &&
      /^(?:[A-X][0-5])*$/.test(s.log) &&
      Number.isInteger(s.hints) &&
      s.hints >= 0 &&
      s.hints <= s.log.length / 2 &&
      typeof s.peek === "boolean"
      ? s
      : null;
  } catch {
    return null;
  }
}
export function restore(original: Board, code: string, s: Parked | null) {
  if (!s || s.code !== code || s.hints > s.log.length / 2) return null;
  const vehicles = original.vehicles.map((v) => ({ ...v }));
  for (let i = 0; i < s.log.length; i += 2) {
    const car = vehicles.find((v) => v.id === s.log[i]);
    if (!car) return null;
    const axis = car.orientation === "H" ? "col" : "row",
      target = Number(s.log[i + 1]);
    if (
      !Number.isInteger(target) ||
      target < 0 ||
      target + car.length > 6 ||
      target === car[axis]
    )
      return null;
    const step = Math.sign(target - car[axis]);
    while (car[axis] !== target) {
      car[axis] += step;
      for (const v of vehicles)
        if (
          v !== car &&
          v.row < car.row + (axis === "row" ? car.length : 1) &&
          car.row < v.row + (v.orientation === "V" ? v.length : 1) &&
          v.col < car.col + (axis === "col" ? car.length : 1) &&
          car.col < v.col + (v.orientation === "H" ? v.length : 1)
        )
          return null;
    }
    if (car.id === "X" && car.col === 4) return null;
  }
  return { ...s, board: { vehicles } };
}
