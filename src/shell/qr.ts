import QRCode from "qrcode";
import jsQR from "jsqr";

export async function renderQrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: "svg",
    margin: 1,
    width: 180,
    color: {
      dark: "#f3efe6",
      light: "#191c1b",
    },
  });
}

export function openQrScanner(onCode: (raw: string) => void): () => void {
  const overlay = document.createElement("div");
  overlay.className = "qr-scanner-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Scan QR code");
  overlay.innerHTML = `<div class="qr-scanner-card"><div class="qr-scanner-head"><h3>Scan QR code</h3><button type="button" id="qrScanClose" class="link-gold">Cancel</button></div><div class="qr-video-wrap"><video id="qrScanVideo" autoplay playsinline muted></video><div class="qr-frame" aria-hidden="true"></div></div><p id="qrScanMsg" class="qr-scan-msg">Point camera at a game invite or puzzle QR code.</p></div>`;
  document.body.append(overlay);

  const video = overlay.querySelector<HTMLVideoElement>("#qrScanVideo")!;
  const msg = overlay.querySelector<HTMLParagraphElement>("#qrScanMsg")!;
  const closeBtn = overlay.querySelector<HTMLButtonElement>("#qrScanClose")!;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  let stopped = false;
  let stream: MediaStream | null = null;
  let rafId: number | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    overlay.remove();
  };

  closeBtn.onclick = stop;
  overlay.onclick = (e) => {
    if (e.target === overlay) stop();
  };

  if (!navigator.mediaDevices?.getUserMedia || !ctx) {
    msg.textContent = "Camera scanning is not available on this device. Paste the link instead.";
    return stop;
  }

  const tick = () => {
    if (stopped) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "dontInvert",
      });
      if (code?.data) {
        stop();
        onCode(code.data);
        return;
      }
    }
    rafId = requestAnimationFrame(tick);
  };

  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "environment" } })
    .then((media) => {
      if (stopped) {
        for (const t of media.getTracks()) t.stop();
        return;
      }
      stream = media;
      video.srcObject = stream;
      void video.play();
      rafId = requestAnimationFrame(tick);
    })
    .catch(() => {
      if (!stopped) {
        msg.textContent = "Camera access was denied. Paste the link instead.";
      }
    });

  return stop;
}
