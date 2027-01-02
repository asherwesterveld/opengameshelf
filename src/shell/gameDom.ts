import { show } from "../shelf/dom";

export type GameShellOptions = {
  title: string;
  mode: string;
  desc?: string;
  playClass?: string;
  statusId?: string;
  statusMarkup?: string;
};

export type GameShellHandles = {
  play: HTMLElement;
  panel: HTMLElement;
  statusStrip: HTMLElement;
  statusEl: HTMLElement;
  modeEl: HTMLElement;
  playArea: HTMLElement;
  body: HTMLElement;
  send: HTMLElement;
  extra: HTMLElement;
  actionBar: HTMLElement;
  setStatus: (text: string) => void;
  setMode: (text: string) => void;
  setActions: (nodes: HTMLElement[]) => void;
  clearActions: () => void;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mountGameShell(opts: GameShellOptions): GameShellHandles {
  const playCls = opts.playClass ? `play ${opts.playClass}` : "play";
  const descHtml = opts.desc ? `<p>${escapeHtml(opts.desc)}</p>` : "";
  const statusId = opts.statusId || "status";
  show(
    `<div class="${playCls}"><small>${escapeHtml(opts.mode)}</small><h2>${escapeHtml(opts.title)}</h2>${descHtml}<div id="panel"><div class="game-status-strip"><div id="${statusId}" role="status">${opts.statusMarkup ?? ""}</div><span class="game-status-mode">${escapeHtml(opts.mode)}</span></div><div class="game-play-area" id="gamePlayArea"><div id="gameBody"></div><section id="send"></section><div id="extra"></div></div><div class="game-action-bar" id="gameActionBar" hidden></div></div></div>`,
  );

  const play = document.querySelector<HTMLElement>("#view .play")!;
  const panel = document.getElementById("panel")!;
  const statusStrip = panel.querySelector<HTMLElement>(".game-status-strip")!;
  const statusEl = document.getElementById(statusId)!;
  const modeEl = statusStrip.querySelector<HTMLElement>(".game-status-mode")!;
  const playArea = document.getElementById("gamePlayArea")!;
  const body = document.getElementById("gameBody")!;
  const send = document.getElementById("send")!;
  const extra = document.getElementById("extra")!;
  const actionBar = document.getElementById("gameActionBar")!;

  return {
    play,
    panel,
    statusStrip,
    statusEl,
    modeEl,
    playArea,
    body,
    send,
    extra,
    actionBar,
    setStatus(text: string) {
      statusEl.textContent = text;
    },
    setMode(text: string) {
      modeEl.textContent = text;
    },
    setActions(nodes: HTMLElement[]) {
      actionBar.replaceChildren(...nodes);
      actionBar.hidden = nodes.length === 0;
    },
    clearActions() {
      actionBar.replaceChildren();
      actionBar.hidden = true;
    },
  };
}

export function ensureSlot(id: "send" | "extra"): HTMLElement {
  const existing = document.getElementById(id);
  if (existing) {
    const playArea = document.querySelector<HTMLElement>(".play .game-play-area");
    const actionBar = document.querySelector<HTMLElement>(".play .game-action-bar");
    if (
      playArea &&
      actionBar &&
      existing.parentElement !== playArea &&
      !playArea.contains(existing) &&
      !existing.closest(".game-dom-slots")
    ) {
      const domSlots = playArea.querySelector<HTMLElement>(".game-dom-slots");
      if (domSlots) domSlots.append(existing);
      else if (playArea.id === "gamePlayArea") playArea.append(existing);
    }
    return existing;
  }
  const el = document.createElement(id === "send" ? "section" : "div");
  el.id = id;
  const container =
    document.querySelector<HTMLElement>(".play .game-dom-slots") ||
    document.querySelector<HTMLElement>(".play .game-play-area") ||
    document.getElementById("panel") ||
    document.querySelector<HTMLElement>("#view .play") ||
    document.getElementById("view")!;
  container.append(el);
  return el;
}

export function placeInActionBar(el: HTMLElement): boolean {
  const bar = document.getElementById("gameActionBar");
  if (!bar) return false;
  bar.hidden = false;
  bar.append(el);
  return true;
}
