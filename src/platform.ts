export const native =
  typeof window !== "undefined" &&
  Boolean(
    (
      window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
    ).Capacitor?.isNativePlatform?.(),
  );
export function shareBase(isNative = native, href = location.href) {
  if (!isNative) return href.split("#")[0];
  const path = new URL(href).pathname;
  return "https://opengameshelf.org" + (path === "/index.html" ? "/" : path);
}
