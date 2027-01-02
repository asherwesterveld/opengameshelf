import { play as match, rules } from "./engine/play";
import { getGame } from "./games/registry";
type StoragePort = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const prefix = "ogs:local:v1:";
function int(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}
function exact(o: object, fields: string) {
  return Object.keys(o).sort().join(" ") === fields;
}

const solvable4x4 = (() => {
  const boards = new Set([0xffff]); // All lights on.
  // Each tile flips itself and its orthogonal neighbors. Flips commute and
  // cancel in pairs, so consider each tile pressed either once or not at all.
  for (let tile = 0; tile < 16; tile++) {
    let mask = 0;
    for (let cell = 0; cell < 16; cell++) {
      if (
        Math.abs((tile % 4) - (cell % 4)) +
          Math.abs(Math.floor(tile / 4) - Math.floor(cell / 4)) <=
        1
      )
        mask |= 1 << (15 - cell);
    }
    for (const board of [...boards]) boards.add(board ^ mask);
  }
  return boards;
})();

function valid(id: string, raw: unknown) {
  if (!raw || typeof raw !== "object" || !getGame(id)?.resumable) return false;
  const v = raw as Record<string, unknown>;
  if (Object.hasOwn(rules, id))
    return (
      exact(v, "log seats") &&
      v.seats === 2 &&
      typeof v.log === "string" &&
      v.log.length > 0 &&
      !match(id, v.log).done
    );
  switch (id) {
    case "race":
    case "dice": {
      if (
        !int(v.seats, 2, 4) ||
        typeof v.log !== "string" ||
        match(id, v.log, v.seats).done
      )
        return false;
      if (!v.hand) return exact(v, "log seats") && v.log.length > 0;
      if (
        id !== "dice" ||
        typeof v.hand !== "object" ||
        !exact(v, "hand log seats") ||
        !exact(v.hand, "dice held rolls")
      )
        return false;
      const hand = v.hand as Record<string, unknown>;
      return (
        int(hand.rolls, 1, 3) &&
        Array.isArray(hand.dice) &&
        hand.dice.length === 5 &&
        hand.dice.every((n) => int(n, 1, 6)) &&
        Array.isArray(hand.held) &&
        hand.held.length === 5 &&
        hand.held.every((x) => typeof x === "boolean")
      );
    }
    case "solo":
      return (
        exact(v, "level lights moves") &&
        int(v.moves, 1, 1e8) &&
        int(v.level, 1, 6) &&
        typeof v.lights === "string" &&
        v.lights.length === (v.level < 4 ? 9 : 16) &&
        /^[01]+$/.test(v.lights) &&
        v.lights.includes("0") &&
        (v.level < 4 || solvable4x4.has(Number.parseInt(v.lights, 2)))
      );
    case "triplet":
      return (
        exact(v, "log") &&
        typeof v.log === "string" &&
        /^[0-9a-f]{1,15}$/.test(v.log)
      );
    case "trail":
    case "sonar":
    case "draft":
    case "words":
    case "digits": {
      if (
        !exact(v, "actions seed") ||
        !int(v.seed, 1, 256) ||
        !Array.isArray(v.actions) ||
        !int(v.actions.length, 1, 4096)
      )
        return false;
      return v.actions.every((x) =>
        id === "words" || id === "digits"
          ? typeof x === "string" &&
            (id === "words" ? /^[A-Z]{4}$/ : /^\d{4}$/).test(x)
          : int(x, 0, id === "draft" ? 3 : 24),
      );
    }
    default:
      return false;
  }
}
export function journal(port?: StoragePort) {
  const access = () => port ?? window.localStorage;
  function read(k: string) {
    const text = access().getItem(prefix + k);
    return text && text.length < 32768 ? JSON.parse(text) : null;
  }
  function write(k: string, v: unknown) {
    try {
      access().setItem(prefix + k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  }
  function remove(id: string) {
    try {
      access().removeItem(prefix + id);
    } catch {}
  }
  function stats(id: string) {
    try {
      const s = read("stats:" + id);
      if (s && int(s.count, 1, 1e9))
        return {
          count: s.count,
          best: int(s.best, 1, 1e8) ? s.best : undefined,
        };
    } catch {}
    return { count: 0, best: undefined };
  }
  return {
    stats,
    remove,
    load(id: string) {
      try {
        const v = read(id);
        if (valid(id, v)) return v;
      } catch {}
      return null;
    },
    save(id: string, v: unknown) {
      try {
        return valid(id, v) && write(id, v);
      } catch {
        return false;
      }
    },
    finish(id: string, moves?: number) {
      remove(id);
      const s = stats(id);
      return write("stats:" + id, {
        count: s.count + 1,
        best: moves ? Math.min(s.best ?? moves, moves) : undefined,
      });
    },
  };
}
