type NativeShareWindow = Window & {
  OgsNative?: {
    share?: (title: string, text: string, url: string) => void;
    shareFile?: (title: string, filename: string, content: string) => void;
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

export async function shareFile(
  title: string,
  filename: string,
  content: string,
): Promise<"shared" | "downloaded" | "failed"> {
  if (
    typeof window !== "undefined" &&
    typeof (window as NativeShareWindow).OgsNative?.shareFile === "function"
  ) {
    try {
      (window as NativeShareWindow).OgsNative!.shareFile!(
        title,
        filename,
        content,
      );
      return "shared";
    } catch {
      // fall through to web share / download
    }
  }
  if (
    typeof File !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      const file = new File([content], filename, { type: "text/plain" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return "shared";
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "shared";
      }
    }
  }
  if (typeof document !== "undefined" && typeof URL !== "undefined") {
    try {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return "downloaded";
    } catch {
      // fall through
    }
  }
  return "failed";
}
