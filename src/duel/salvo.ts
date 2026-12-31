export const SALVO_SIZE = 6;
export const SHIP_LENGTHS = [3, 2, 2] as const;

export type Ship = number[]; // cell indices 0..35
export type Fleet = Ship[];

export type ShotResult = {
  cell: number;
  hit: boolean;
  sunk: number | null; // ship index if this shot sank it
};

export function validCell(cell: number): boolean {
  return Number.isInteger(cell) && cell >= 0 && cell < SALVO_SIZE * SALVO_SIZE;
}

export function validShip(cells: number[], expectedLength: number): boolean {
  if (cells.length !== expectedLength) return false;
  if (!cells.every(validCell) || new Set(cells).size !== cells.length) {
    return false;
  }
  const sorted = [...cells].sort((a, b) => a - b);
  const rows = sorted.map((c) => Math.floor(c / SALVO_SIZE));
  const cols = sorted.map((c) => c % SALVO_SIZE);
  const horizontal =
    rows.every((r) => r === rows[0]) &&
    cols.every((c, i) => i === 0 || c === cols[i - 1] + 1);
  const vertical =
    cols.every((c) => c === cols[0]) &&
    rows.every((r, i) => i === 0 || r === rows[i - 1] + 1);
  return horizontal || vertical;
}

export function validFleet(fleet: Fleet): boolean {
  if (fleet.length !== SHIP_LENGTHS.length) return false;
  const seen = new Set<number>();
  for (let i = 0; i < SHIP_LENGTHS.length; i++) {
    if (!validShip(fleet[i], SHIP_LENGTHS[i])) return false;
    for (const c of fleet[i]) {
      if (seen.has(c)) return false;
      seen.add(c);
    }
  }
  return true;
}

export function survivingShips(fleet: Fleet, enemyShots: number[]): number {
  const shotSet = new Set(enemyShots);
  return fleet.filter((ship) => ship.some((c) => !shotSet.has(c))).length;
}

export function resolveVolley(
  fleet: Fleet,
  priorShots: number[],
  volley: number[],
): ShotResult[] {
  const history = new Set(priorShots);
  const results: ShotResult[] = [];
  for (const cell of volley) {
    history.add(cell);
    const shipIndex = fleet.findIndex((s) => s.includes(cell));
    if (shipIndex === -1) {
      results.push({ cell, hit: false, sunk: null });
    } else {
      const sunkNow = fleet[shipIndex].every((c) => history.has(c));
      results.push({ cell, hit: true, sunk: sunkNow ? shipIndex : null });
    }
  }
  return results;
}

export function fleetDestroyed(fleet: Fleet, enemyShots: number[]): boolean {
  return survivingShips(fleet, enemyShots) === 0;
}

export function autoPlaceFleet(): Fleet {
  const occupied = new Set<number>();
  const fleet: Fleet = [];
  for (const len of SHIP_LENGTHS) {
    let placed: Ship | null = null;
    for (let tries = 0; tries < 200; tries++) {
      const horiz = Math.random() < 0.5;
      const r = Math.floor(
        Math.random() * (horiz ? SALVO_SIZE : SALVO_SIZE - len + 1),
      );
      const c = Math.floor(
        Math.random() * (horiz ? SALVO_SIZE - len + 1 : SALVO_SIZE),
      );
      const ship = Array.from({ length: len }, (_, k) =>
        (r + (horiz ? 0 : k)) * SALVO_SIZE + (c + (horiz ? k : 0)),
      );
      if (ship.every((cell) => !occupied.has(cell))) {
        placed = ship;
        break;
      }
    }
    if (!placed) throw Error("Failed to place ship");
    placed.forEach((cell) => occupied.add(cell));
    fleet.push(placed);
  }
  return fleet;
}
