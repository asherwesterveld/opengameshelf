import type { Root } from "react-dom/client";
import type { LiveTransport } from "../transport/types";
import { shareBase } from "../platform";
import { canShare, shareTurn } from "../share";
import { journal } from "../resume";
import { ensureSlot, placeInActionBar } from "../shell/gameDom";
import { clearGameMenu } from "../shell/gameMenu";

export const saves = journal();

export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export const view = $("view");

export let root: Root | null = null;
export let pc: RTCPeerConnection | null = null;
export let channel: RTCDataChannel | null = null;
export let transport: LiveTransport | null = null;
export let epoch = 0;

export function setRoot(next: Root | null) {
  root = next;
}

export function setPeer(next: RTCPeerConnection | null) {
  pc = next;
}

export function setChannel(next: RTCDataChannel | null) {
  channel = next;
}

export function setTransport(next: LiveTransport | null) {
  transport = next;
}

export function bumpEpoch(): number {
  return ++epoch;
}

export function show(markup: string) {
  root?.unmount();
  root = null;
  window.scrollTo(0, 0);
  $("err").textContent = "";
  view.innerHTML = markup;
}

export function fail(s: string) {
  $("err").textContent = s;
}

export function clear() {
  (document.querySelector("dialog.paper-dialog[open]") as HTMLDialogElement | null)?.close();
  clearGameMenu();
  epoch++;
  if (channel) {
    channel.onclose =
      channel.onmessage =
      channel.onerror =
      channel.onopen =
        null;
    channel.close();
  }
  if (pc) {
    pc.ondatachannel = pc.onconnectionstatechange = null;
    pc.close();
  }
  if (transport) {
    const active = transport;
    transport = null;
    void active.leave();
  }
  pc = channel = null;
}

export function checkpoint(id: string, data: Record<string, unknown>) {
  if (!saves.save(id, data)) {
    fail("Progress could not be saved on this device.");
  }
}

export function link(fragment: string): string {
  return shareBase() + "#" + fragment;
}

export function rematch(again: () => void) {
  const btn = document.createElement("button");
  btn.id = "rematch";
  btn.className = "cta-primary";
  btn.textContent = "Play again";
  btn.onclick = again;
  if (!placeInActionBar(btn)) {
    ensureSlot("extra").append(btn);
  }
}

export function keyButton() {
  const input = $<HTMLInputElement>("key");
  const btn = document.createElement("button");
  btn.textContent = "Copy key separately";
  btn.id = "copyKey";
  btn.className = "alt";
  input.after(btn);
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      btn.textContent = "Key copied";
    } catch {
      input.select();
      btn.textContent = "Copy selected key";
    }
  };
}

export function output(text: string, label = "Share result") {
  const hasShare = canShare();
  ensureSlot("send").innerHTML =
    `<label for=out>${label}</label><textarea readonly id=out rows=3></textarea><div class=row>${hasShare ? "<button id=share>Share…</button><button id=copy class=alt>Copy</button>" : "<button id=copy>Copy</button>"}</div>`;
  $<HTMLTextAreaElement>("out").value = text;
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      $("copy").textContent = "Copied";
    } catch {
      $<HTMLTextAreaElement>("out").select();
      fail("Copy the selected text manually.");
    }
  };
  const shareBtn = document.getElementById("share");
  if (shareBtn) {
    shareBtn.onclick = () => {
      const trimmed = text.trim();
      if (/^https?:\/\//.test(trimmed) && !trimmed.includes("\n")) {
        void shareTurn(document.title, "", trimmed);
        return;
      }
      const lines = trimmed.split("\n");
      const lastLine = lines[lines.length - 1];
      if (/^https?:\/\//.test(lastLine)) {
        lines.pop();
        void shareTurn(document.title, lines.join("\n"), lastLine);
      } else {
        void shareTurn(document.title, trimmed, "");
      }
    };
  }
}

export function grid(
  n: number,
  draw: (b: HTMLButtonElement, i: number) => void,
  play: (i: number) => void,
) {
  const el = $("grid");
  el.style.gridTemplateColumns = `repeat(${n},1fr)`;
  el.replaceChildren();
  for (let i = 0; i < n * n; i++) {
    const b = document.createElement("button");
    draw(b, i);
    b.setAttribute(
      "aria-label",
      `Row ${1 + Math.floor(i / n)}, column ${1 + (i % n)}: ${b.title || b.textContent || "empty"}`,
    );
    b.onclick = () => play(i);
    el.append(b);
  }
}
