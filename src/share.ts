export async function shareTurn(
  title: string,
  text: string,
  url: string,
): Promise<"shared" | "copied" | "failed"> {
  const payload = url ? `${text}\n${url}` : text;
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
