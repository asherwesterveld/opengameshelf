import { readUserPrefs } from "./storage";

let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!readUserPrefs().sound) return null;
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(
  ac: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak = 0.08,
  type: OscillatorType = "triangle",
) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  const t = ac.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(gainPeak, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration + 0.01);
}

export function playTap(): void {
  try {
    const ac = getCtx();
    if (!ac) return;
    tone(ac, 480, 0, 0.045, 0.06, "triangle");
  } catch {
    // ignore audio errors
  }
}

export function playRoll(): void {
  try {
    const ac = getCtx();
    if (!ac) return;
    tone(ac, 320, 0, 0.04, 0.05, "sine");
    tone(ac, 420, 0.055, 0.04, 0.05, "sine");
    tone(ac, 540, 0.11, 0.05, 0.06, "triangle");
  } catch {
    // ignore audio errors
  }
}

export function playWin(): void {
  try {
    const ac = getCtx();
    if (!ac) return;
    tone(ac, 523.25, 0, 0.14, 0.07, "triangle");
    tone(ac, 659.25, 0.09, 0.16, 0.07, "triangle");
    tone(ac, 783.99, 0.18, 0.28, 0.08, "triangle");
  } catch {
    // ignore audio errors
  }
}
