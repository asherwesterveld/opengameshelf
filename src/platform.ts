type CapacitorWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      App?: {
        addListener?: (
          event: "appUrlOpen",
          cb: (data: { url: string }) => void,
        ) => void;
      };
    };
  };
};

export const native =
  typeof window !== "undefined" &&
  Boolean((window as CapacitorWindow).Capacitor?.isNativePlatform?.());

export function isNativePlatform(): boolean {
  return native;
}

if (native && typeof document !== "undefined") {
  document.documentElement.classList.add("is-native");
}

export function carJamEntry(isNative = native): string {
  return isNative ? "/carjam.html" : "/carjam/";
}

export function shareBase(isNative = native, href = location.href) {
  if (!isNative) return href.split("#")[0];
  const path = new URL(href).pathname;
  if (path === "/carjam.html") return "https://opengameshelf.org/carjam/";
  return "https://opengameshelf.org" + (path === "/index.html" ? "/" : path);
}

export function initNativeLinks(onUrl: (url: URL) => void): void {
  if (!native || typeof window === "undefined") return;
  const handle = (raw: string) => {
    try {
      const parsed = new URL(raw);
      if (parsed.hostname !== "opengameshelf.org") return;
      if (parsed.pathname.startsWith("/carjam")) {
        location.replace("/carjam.html" + parsed.search + parsed.hash);
        return;
      }
      onUrl(parsed);
    } catch {
      // ignore malformed incoming URLs
    }
  };
  const win = window as CapacitorWindow & { __ogsPendingUrl?: string };
  if (win.__ogsPendingUrl) {
    const pending = win.__ogsPendingUrl;
    delete win.__ogsPendingUrl;
    handle(pending);
  }
  window.addEventListener("ogs-open-url", (event) => {
    const detail = (event as CustomEvent<string>).detail;
    if (typeof detail === "string") {
      delete win.__ogsPendingUrl;
      handle(detail);
    }
  });
  try {
    const appPlugin = win.Capacitor?.Plugins?.App;
    appPlugin?.addListener?.("appUrlOpen", ({ url }) => handle(url));
  } catch {
    // ignore if App plugin is not registered
  }
}
