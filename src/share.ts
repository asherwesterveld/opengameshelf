type NativeShareWindow = Window & {
  OgsNative?: {
    share?: (title: string, text: string, url: string) => void;
  };
};

export function canShare(): boolean {
  if (typeof window !== "undefined" && typeof (window as NativeShareWindow).OgsNative?.share === "function") {
    return true;
  }
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

export async function shareTurn(
  title: string,
  text: string,
  url: string,
): Promise<"shared" | "copied" | "failed"> {
  const payload = url ? `${text}\n${url}` : text;
  if (typeof window !== "undefined" && typeof (window as NativeShareWindow).OgsNative?.share === "function") {
    try {
      (window as NativeShareWindow).OgsNative!.share!(title, text, url);
      return "shared";
    } catch {
      // fall through to web share / clipboard
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, ...(url ? { url } : {}) });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "shared";
      }
    }
  }
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(url || payload);
      return "copied";
    } catch {
      // fall through
    }
  }
  return "failed";
}
