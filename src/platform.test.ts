import { expect, it } from "vitest";
import { carJamEntry, shareBase } from "./platform";
it("shares web paths rather than the native WebView origin", () => {
  expect(shareBase(true, "capacitor://localhost/index.html")).toBe(
    "https://opengameshelf.org/",
  );
  expect(shareBase(true, "https://localhost/carjam.html")).toBe(
    "https://opengameshelf.org/carjam/",
  );
  expect(shareBase(false, "https://example.org/#old")).toBe(
    "https://example.org/",
  );
  expect(carJamEntry(false)).toBe("/carjam/");
  expect(carJamEntry(true)).toBe("/carjam.html");
});
