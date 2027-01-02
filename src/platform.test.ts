import { afterEach, describe, expect, it, vi } from "vitest";
import { carJamEntry, initNativeLinks, shareBase } from "./platform";

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe("initNativeLinks", () => {
  it("routes /carjam and root deep links to onUrl without redirecting", () => {
    const listeners = new Map<string, Array<(event: { detail?: string }) => void>>();
    let appOpenCb: ((data: { url: string }) => void) | undefined;
    const replaceSpy = vi.fn();

    vi.stubGlobal("location", { replace: replaceSpy });
    vi.stubGlobal("window", {
      __ogsPendingUrl: "https://opengameshelf.org/carjam/?code=ABC-123",
      addEventListener: (
        ev: string,
        cb: (event: { detail?: string }) => void,
      ) => {
        const list = listeners.get(ev) ?? [];
        list.push(cb);
        listeners.set(ev, list);
      },
      Capacitor: {
        Plugins: {
          App: {
            addListener: (
              event: string,
              cb: (data: { url: string }) => void,
            ) => {
              if (event === "appUrlOpen") appOpenCb = cb;
            },
          },
        },
      },
    });

    const received: string[] = [];
    initNativeLinks((url) => received.push(url.href), true);

    expect(received).toEqual([
      "https://opengameshelf.org/carjam/?code=ABC-123",
    ]);
    expect(replaceSpy).not.toHaveBeenCalled();

    for (const cb of listeners.get("ogs-open-url") ?? []) {
      cb({ detail: "https://opengameshelf.org/carjam/print?mode=print" });
      cb({ detail: "https://evil.example.com/carjam/" });
    }
    appOpenCb?.({ url: "https://opengameshelf.org/high-five/#live=r1.p1" });

    expect(received).toEqual([
      "https://opengameshelf.org/carjam/?code=ABC-123",
      "https://opengameshelf.org/carjam/print?mode=print",
      "https://opengameshelf.org/high-five/#live=r1.p1",
    ]);
    expect(replaceSpy).not.toHaveBeenCalled();
  });
});
