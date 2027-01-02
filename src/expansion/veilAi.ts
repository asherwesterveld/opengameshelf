import {
  GATES,
  LANES,
  type Lane,
  type Route,
  type Signal,
  type TrapPair,
} from "./veil";

export function pickVeilRoute(rng: () => number = Math.random): {
  route: Route;
  signal: Signal;
} {
  const startLane = LANES[Math.floor(rng() * LANES.length)];
  const lanes: Lane[] = [startLane];
  for (let gate = 1; gate < GATES.length; gate++) {
    const prev = lanes[gate - 1];
    const choices = LANES.filter((lane) => Math.abs(lane - prev) <= 1);
    lanes.push(choices[Math.floor(rng() * choices.length)]);
  }
  const route: Route = [lanes[0], lanes[1], lanes[2], lanes[3]];
  const signalGate = GATES[Math.floor(rng() * GATES.length)];
  const signal: Signal = { gate: signalGate, lane: route[signalGate] };
  return { route, signal };
}

export function pickVeilTraps(
  signal: Signal,
  rng: () => number = Math.random,
): TrapPair {
  const unlitGates = GATES.filter((g) => g !== signal.gate);
  // Score every (gate, lane) reachable from the signal by how many valid routes pass through it.
  const scored: { spot: Signal; weight: number }[] = [];
  for (const gate of unlitGates) {
    const dist = Math.abs(gate - signal.gate);
    for (const lane of LANES) {
      if (Math.abs(lane - signal.lane) > dist) continue;
      const centerBias = lane === 1 ? 3 : 1;
      const proximityBias = dist === 1 ? 4 : 2;
      scored.push({
        spot: { gate, lane },
        weight: centerBias + proximityBias + rng() * 1.5,
      });
    }
  }
  scored.sort((a, b) => b.weight - a.weight);
  const first = scored[0].spot;
  const second = scored.find((s) => s.spot.gate !== first.gate)!.spot;
  return [first, second];
}
