import { expect, it } from "vitest";
import { shareBase } from "./platform";
it("shares web paths rather than the native WebView origin", () => {
  expect(shareBase(true, "capacitor://localhost/index.html")).toBe(
    "https://opengameshelf.org/",
  );
  expect(shareBase(false, "https://example.org/#old")).toBe(
    "https://example.org/",
  );
});
