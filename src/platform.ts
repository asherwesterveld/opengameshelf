export const native =
  typeof window !== "undefined" &&
  Boolean(
    (
      window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
    ).Capacitor?.isNativePlatform?.(),
  );
export function shareBase(isNative = native, href = location.href) {
  return isNative ? "https://opengameshelf.org/" : href.split("#")[0];
}
