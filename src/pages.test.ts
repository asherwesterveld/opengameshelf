import { it, expect } from "vitest";
import { paths, gameAt } from "./pages";
it("resolves game directories with or without trailing slash", () => {
  expect(Object.keys(paths)).toHaveLength(24);
  for (const [id, path] of Object.entries(paths))
    for (const suffix of ["", "/", "/index.html"])
      expect(gameAt("/" + path + suffix)).toBe(id);
  expect(gameAt("/carjam/guide.html")).toBeUndefined();
  expect(gameAt("/carjam/")).toBe("car");
  expect(gameAt("/high-five")).toBe("dice");
  expect(gameAt("/sudoku/")).toBe("sudoku");
  expect(gameAt("/four-in-a-row")).toBe("connect4");
  expect(gameAt("/pipe-connect/")).toBe("flow");
});
