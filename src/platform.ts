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
  try {
    const appPlugin = (window as CapacitorWindow).Capacitor?.Plugins?.App;
    appPlugin?.addListener?.("appUrlOpen", ({ url }) => {
      try {
        const parsed = new URL(url);
        if (parsed.hostname === "opengameshelf.org") {
          onUrl(parsed);
        }
      } catch {
        // ignore malformed incoming URLs
      }
    });
  } catch {
    // ignore if App plugin is not registered
  }
}
