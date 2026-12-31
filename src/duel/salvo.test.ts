import { describe, expect, it } from "vitest";
import {
  autoPlaceFleet,
  fleetDestroyed,
  resolveVolley,
  survivingShips,
  validFleet,
} from "./salvo";

describe("Salvo Fleet engine", () => {
  const fleetA = [
    [0, 1, 2], // length 3 horizontal
    [12, 18], // length 2 vertical
    [28, 29], // length 2 horizontal
  ];

  it("validates legal and illegal fleets", () => {
    expect(validFleet(fleetA)).toBe(true);
    expect(validFleet([[0, 1, 2], [0, 6], [28, 29]])).toBe(false); // overlap
    expect(validFleet([[0, 2, 3], [12, 18], [28, 29]])).toBe(false); // gap
    expect(validFleet([[4, 5, 6], [12, 18], [28, 29]])).toBe(false); // row wrap
    expect(validFleet(autoPlaceFleet())).toBe(true);
  });

  it("resolves volleys, tracks surviving ships, and detects victory", () => {
    expect(survivingShips(fleetA, [])).toBe(3);

    const v1 = resolveVolley(fleetA, [], [12, 18, 35]);
    expect(v1).toEqual([
      { cell: 12, hit: true, sunk: null },
      { cell: 18, hit: true, sunk: 1 },
      { cell: 35, hit: false, sunk: null },
    ]);
    expect(survivingShips(fleetA, [12, 18, 35])).toBe(2);
    expect(fleetDestroyed(fleetA, [12, 18, 35])).toBe(false);

    const allHits = [0, 1, 2, 12, 18, 28, 29];
    expect(survivingShips(fleetA, allHits)).toBe(0);
    expect(fleetDestroyed(fleetA, allHits)).toBe(true);
  });
});
