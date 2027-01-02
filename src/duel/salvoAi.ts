import {
  SALVO_SIZE,
  autoPlaceFleet,
  type Fleet,
  type ShotResult,
} from "./salvo";

export function placeAiFleet(): Fleet {
  return autoPlaceFleet();
}

export function pickSalvoVolley(
  shotsFired: readonly number[],
  results: readonly ShotResult[],
  maxShots: number,
  gridSize = SALVO_SIZE,
): number[] {
  const totalCells = gridSize * gridSize;
  const fired = new Set(shotsFired);
  const openCells: number[] = [];
  for (let i = 0; i < totalCells; i++) {
    if (!fired.has(i)) openCells.push(i);
  }
  if (openCells.length === 0 || maxShots <= 0) return [];

  const count = Math.min(maxShots, openCells.length);
  const hitSet = new Set(results.filter((r) => r.hit).map((r) => r.cell));
  const missSet = new Set(results.filter((r) => !r.hit).map((r) => r.cell));

  // Score candidate open cells:
  // 1) Adjacent to hits (stronger if collinear with another hit!)
  // 2) Checkerboard parity for hunting 2+ cell ships
  // 3) Center bias
  const candidates = openCells.map((cell) => {
    const r = Math.floor(cell / gridSize);
    const c = cell % gridSize;
    let score = 0;

    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const;

    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) continue;
      const neighbor = nr * gridSize + nc;
      if (hitSet.has(neighbor)) {
        score += 100;
        // Check collinear continuation (two hits in a line pointing at this cell)
        const nr2 = nr + dr;
        const nc2 = nc + dc;
        if (nr2 >= 0 && nr2 < gridSize && nc2 >= 0 && nc2 < gridSize) {
          if (hitSet.has(nr2 * gridSize + nc2)) {
            score += 80;
          }
        }
      } else if (missSet.has(neighbor)) {
        score -= 2;
      }
    }

    if ((r + c) % 2 === 0) score += 12;

    const centerDist =
      Math.abs(r - (gridSize - 1) / 2) + Math.abs(c - (gridSize - 1) / 2);
    score += Math.max(0, 5 - centerDist);

    return { cell, score };
  });

  candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);

  // Pick top cells, spreading out hunting shots if none are adjacent to hits.
  const chosen: number[] = [];
  const chosenSet = new Set<number>();

  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (cand.score < 50) {
      // Avoid bunching pure hunt shots right next to each other when alternatives exist.
      const r = Math.floor(cand.cell / gridSize);
      const c = cand.cell % gridSize;
      const adjChosen = chosen.some((prev) => {
        const pr = Math.floor(prev / gridSize);
        const pc = prev % gridSize;
        return Math.abs(pr - r) + Math.abs(pc - c) === 1;
      });
      if (adjChosen && candidates.length - chosen.length > count) continue;
    }
    chosen.push(cand.cell);
    chosenSet.add(cand.cell);
  }

  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (!chosenSet.has(cand.cell)) {
      chosen.push(cand.cell);
      chosenSet.add(cand.cell);
    }
  }

  return chosen;
}
