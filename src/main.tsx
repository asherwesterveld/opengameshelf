import "./styles/app.css";
import "./shelf.js";
if (import.meta.env.PROD && location.protocol !== "file:" && !location.pathname.endsWith("portable.html") && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Ignore registration failures (e.g. private mode)
    });
  });
}