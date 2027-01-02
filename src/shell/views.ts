import { cardArt, heroArt } from "../library/art.js";
import type { CarJamMenuAction } from "../carjam/App";
import {
  GAME_REGISTRY,
  RESUMABLE_GAME_IDS,
  getGame,
  type GameRegistryEntry,
} from "../games/registry";
import { available, daily, modes } from "../engine/play";
import { parked, slot as carJamSlot } from "../carjam/parking";
import { carJamEntry, native } from "../platform";
import { openSheet } from "../paper";
import QRCode from "qrcode";
import { shareTurn } from "../share";
import {
  getCastState,
  setCastInteractive,
  startDisplayRoom,
  startGoogleCast,
  stopDisplayRoom,
  stopGoogleCast,
  subscribeCastState,
  syncNativeCastAppId,
} from "../cast/sender";
import { openQrScanner } from "./qr";
import { playTap } from "./sound";
import { $, saves } from "../shelf/dom";
import { streak } from "../shelf/solo";
import {
  exportBackupJson,
  hapticTap,
  importBackupJson,
  readLibraryPrefs,
  readUserPrefs,
  saveLibraryPrefs,
  saveUserPrefs,
  type ShelfSort,
} from "./storage";
import { SHELF_SORT_OPTIONS, sortGames } from "./sort";

export type TabId = "library" | "shelf" | "you";

export type GameDef = GameRegistryEntry;

export const GAME_LIST: readonly GameDef[] = GAME_REGISTRY;

const RESUMABLE_IDS = RESUMABLE_GAME_IDS;

let toastTimer: number | null = null;
let pendingDiscard: { id: string; commit: () => void } | null = null;

function flushPendingDiscard() {
  if (pendingDiscard) {
    pendingDiscard.commit();
    pendingDiscard = null;
  }
}

export function showToast(
  message: string,
  actionLabel?: string,
  onAction?: () => void,
) {
  if (toastTimer) window.clearTimeout(toastTimer);
  const el = $("appToast");
  const msgEl = $("toastMsg");
  const btn = $<HTMLButtonElement>("toastUndo");
  msgEl.textContent = message;
  if (actionLabel && onAction) {
    btn.textContent = actionLabel;
    btn.hidden = false;
    btn.onclick = () => {
      onAction();
      el.classList.remove("show");
      if (toastTimer) window.clearTimeout(toastTimer);
    };
  } else {
    btn.hidden = true;
    btn.onclick = null;
  }
  el.classList.add("show");
  toastTimer = window.setTimeout(() => {
    el.classList.remove("show");
    flushPendingDiscard();
  }, 4000);
}

export function closeAllSheets() {
  $("sheetBackdrop").classList.remove("open");
  for (const id of [
    "filterSheet",
    "launchSheet",
    "joinSheet",
    "rulesSheet",
    "overflowSheet",
    "castSheet",
  ]) {
    document.getElementById(id)?.classList.remove("open");
  }
}

export function openRulesSheet(title: string, rulesText: string) {
  const sheet = $("rulesSheet");
  sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><h2>${title}</h2><button type="button" id="rulesCloseBtn" class="link-gold">Done</button></div><p style="margin:0;color:var(--text-secondary);font-size:14px;line-height:1.5">${rulesText}</p>`;
  openModalSheet("rulesSheet");
  $("rulesCloseBtn").onclick = closeAllSheets;
}

export function openOverflowSheet(opts: {
  title: string;
  printable?: boolean;
  extraActions?: CarJamMenuAction[];
  onNewGame?: () => void;
  onPrint?: () => void;
  onBack: () => void;
}) {
  const sheet = $("overflowSheet");
  const rows: string[] = [];
  const extraActions = opts.extraActions ?? [];
  extraActions.forEach((act, idx) => {
    const metaHtml = act.meta
      ? `<small style="color:var(--text-secondary)">${act.meta}</small>`
      : "";
    rows.push(
      `<button type="button" data-extra-idx="${idx}" class="launch-mode-btn secondary${act.active ? " active" : ""}" aria-pressed="${Boolean(act.active)}"><span>${act.label}</span>${metaHtml}</button>`,
    );
  });
  if (opts.onNewGame) {
    rows.push(
      `<button type="button" id="ovNewGame" class="launch-mode-btn secondary"><span>New game</span><span aria-hidden="true">↻</span></button>`,
    );
  }
  const cs = getCastState();
  const castLabel = cs.googleConnected
    ? `Cast · ${cs.googleDeviceName || "Connected"}`
    : cs.displayUrl
      ? "Display Link active"
      : "Cast to display";
  rows.push(
    `<button type="button" id="ovCast" class="launch-mode-btn secondary"><span>${cs.googleConnected || cs.displayUrl ? '<span class="cast-dot" aria-hidden="true"></span> ' : ""}${castLabel}</span><span aria-hidden="true">▣</span></button>`,
  );
  if (opts.printable && opts.onPrint) {
    rows.push(
      `<button type="button" id="ovPrint" class="launch-mode-btn secondary"><span>Print</span><span aria-hidden="true">⎙</span></button>`,
    );
  }
  rows.push(
    `<button type="button" id="ovBack" class="launch-mode-btn secondary"><span>Back to shelf</span><span aria-hidden="true">‹</span></button>`,
  );
  sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><h2>${opts.title}</h2><button type="button" id="ovCloseBtn" class="link-gold">Done</button></div><div class="launch-modes">${rows.join("")}</div>`;
  openModalSheet("overflowSheet");
  $("ovCloseBtn").onclick = closeAllSheets;
  for (const btn of sheet.querySelectorAll<HTMLButtonElement>("[data-extra-idx]")) {
    const idx = Number(btn.dataset.extraIdx);
    const act = extraActions[idx];
    if (act) {
      btn.onclick = () => {
        closeAllSheets();
        act.onSelect();
      };
    }
  }
  const newBtn = document.getElementById("ovNewGame");
  if (newBtn && opts.onNewGame) {
    newBtn.onclick = () => {
      closeAllSheets();
      opts.onNewGame!();
    };
  }
  const castBtn = document.getElementById("ovCast");
  if (castBtn) {
    castBtn.onclick = () => {
      closeAllSheets();
      openCastSheet();
    };
  }
  const printBtn = document.getElementById("ovPrint");
  if (printBtn && opts.onPrint) {
    printBtn.onclick = () => {
      closeAllSheets();
      opts.onPrint!();
    };
  }
  $("ovBack").onclick = () => {
    closeAllSheets();
    opts.onBack();
  };
}

function openModalSheet(sheetId: string) {
  closeAllSheets();
  $("sheetBackdrop").classList.add("open");
  $(sheetId).classList.add("open");
}

let castUnsub: (() => void) | null = null;

export function openCastSheet() {
  const sheet = $("castSheet");
  if (castUnsub) {
    castUnsub();
    castUnsub = null;
  }

  const render = () => {
    const s = getCastState();
    const prefs = readUserPrefs();
    const appId = prefs.castAppId || "";
    const statusText = s.googleConnected
      ? `Connected to ${s.googleDeviceName || "Cast device"}`
      : s.displayUrl
        ? s.displayPeers > 0
          ? `Display connected (${s.displayPeers})`
          : "Waiting for display to open link…"
        : "Ready to cast";

    sheet.innerHTML = `<div class="sheet-handle"></div>
      <div class="sheet-head"><h2>Cast to display</h2><button type="button" class="sheet-close-btn" aria-label="Close">×</button></div>
      <div class="cast-status-pill"><span class="cast-dot${s.googleConnected || s.displayPeers > 0 ? "" : " idle"}" aria-hidden="true"></span><span>${statusText}</span></div>
      ${s.error ? `<p class="cast-error">${s.error}</p>` : ""}
      <div class="cast-mode-toggle" role="group" aria-label="Display mode">
        <button type="button" id="castModeTabletop" class="${!s.interactiveMode ? "active" : ""}">Tabletop display</button>
        <button type="button" id="castModeTouch" class="${s.interactiveMode ? "active" : ""}">Touchscreen play</button>
      </div>
      <div class="cast-section">
        <div class="cast-section-title">Google Cast (Nest Hub / TV)</div>
        ${
          appId
            ? `<div class="launch-modes">${
                s.googleConnected
                  ? `<button type="button" id="castGoogleStop" class="launch-mode-btn secondary"><span>Disconnect · ${s.googleDeviceName || "Cast"}</span><span aria-hidden="true">■</span></button>`
                  : `<button type="button" id="castGoogleStart" class="cta-gold">${s.googleBusy ? "Connecting…" : "Cast to Nest Hub"}</button>`
              }</div>`
            : `<div class="sheet-field" style="margin-bottom:8px"><input id="castAppIdInput" type="text" placeholder="Google Cast App ID" autocomplete="off" spellcheck="false"></div>
              <div class="turn-actions"><button type="button" id="castAppIdSave">Save App ID</button></div>
              <p class="cast-hint">Register <code>opengameshelf.org/cast-receiver.html</code> as a Custom Web Receiver in Google Cast Console and paste the App ID here.</p>`
        }
      </div>
      <div class="cast-section">
        <div class="cast-section-title">Display Link &amp; QR (no setup needed)</div>
        ${
          s.displayUrl
            ? `<div class="cast-qr-wrap"><canvas id="castQrCanvas" class="cast-qr"></canvas></div>
               <div class="launch-modes">
                 <button type="button" id="castDisplayShare" class="cta-gold">Share Display Link</button>
                 <div class="turn-actions">
                   <button type="button" id="castDisplayCopy" class="alt">Copy link</button>
                   <button type="button" id="castDisplayStop" class="alt">Stop</button>
                 </div>
               </div>`
            : `<div class="launch-modes"><button type="button" id="castDisplayStart" class="launch-mode-btn secondary"><span>${s.displayBusy ? "Starting…" : "Start Display Link"}</span><span aria-hidden="true">⊞</span></button></div>`
        }
      </div>`;

    sheet.querySelector<HTMLButtonElement>(".sheet-close-btn")!.onclick = () => {
      if (castUnsub) {
        castUnsub();
        castUnsub = null;
      }
      closeAllSheets();
    };
    $("castModeTabletop").onclick = () => setCastInteractive(false);
    $("castModeTouch").onclick = () => setCastInteractive(true);

    const gStart = document.getElementById("castGoogleStart");
    if (gStart) gStart.onclick = () => void startGoogleCast(appId);
    const gStop = document.getElementById("castGoogleStop");
    if (gStop) gStop.onclick = () => stopGoogleCast();

    const saveIdBtn = document.getElementById("castAppIdSave");
    if (saveIdBtn) {
      saveIdBtn.onclick = () => {
        const raw = $<HTMLInputElement>("castAppIdInput").value.trim().replace(/[^A-Za-z0-9_-]/g, "");
        if (!raw) {
          showToast("Paste a valid Cast App ID");
          return;
        }
        const p = readUserPrefs();
        p.castAppId = raw;
        saveUserPrefs(p);
        syncNativeCastAppId(raw);
        showToast("Cast App ID saved");
        render();
      };
    }

    const dStart = document.getElementById("castDisplayStart");
    if (dStart) {
      dStart.onclick = () => {
        void startDisplayRoom().catch(() => {
          showToast("Could not start Display Link");
        });
      };
    }
    const dStop = document.getElementById("castDisplayStop");
    if (dStop) dStop.onclick = () => void stopDisplayRoom();
    const dShare = document.getElementById("castDisplayShare");
    if (dShare) {
      dShare.onclick = () => {
        void shareTurn("Open Game Shelf Display", "Open on your smart display or TV:", s.displayUrl);
      };
    }
    const dCopy = document.getElementById("castDisplayCopy");
    if (dCopy) {
      dCopy.onclick = () => {
        void navigator.clipboard?.writeText(s.displayUrl).then(
          () => showToast("Display link copied"),
          () => showToast("Could not copy link"),
        );
      };
    }
    const qrCanvas = document.getElementById("castQrCanvas") as HTMLCanvasElement | null;
    if (qrCanvas && s.displayUrl) {
      void QRCode.toCanvas(qrCanvas, s.displayUrl, {
        width: 176,
        margin: 1,
        color: { dark: "#191c1b", light: "#f3ede2" },
      });
    }
  };

  openModalSheet("castSheet");
  castUnsub = subscribeCastState(() => {
    if (!sheet.classList.contains("open")) {
      if (castUnsub) {
        castUnsub();
        castUnsub = null;
      }
      return;
    }
    render();
  });
}

function gameById(id: string): GameDef | undefined {
  return getGame(id);
}

export type ShellCallbacks = {
  switchTab: (tab: TabId) => void;
  launchGame: (
    gameId: string,
    mode: "solo" | "local" | "mail" | "live" | "ble",
    seats?: number,
  ) => void;
  resumeGame: (gameId: string, data: Record<string, unknown>) => void;
  openCarJam: (opts?: { mode?: "single" | "bulk"; code?: string }) => void;
  openDaily: () => void;
  openJoinFragment: (fragment: string) => void;
  rerender: (opts?: { keepSheets?: boolean }) => void;
};

function renderCompactCard(
  g: GameDef,
  favs: Set<string>,
  onOpen: () => void,
  onToggleFav: (btn: HTMLButtonElement, card: HTMLElement) => void,
): HTMLElement {
  const isFav = favs.has(g.id);
  const card = document.createElement("article");
  card.className = "ogs-card";
  card.dataset.game = g.id;
  card.innerHTML = `<div class="ogs-card-art" data-palette="${g.palette}">${cardArt(g.artKey)}</div><div class="ogs-card-body"><div class="ogs-card-head"><h3 class="ogs-card-title">${g.title}</h3><button type="button" class="ogs-fav-btn" aria-pressed="${isFav}" aria-label="${isFav ? "Remove" : "Favorite"} ${g.title}">${isFav ? "★" : "☆"}</button></div><p class="ogs-card-meta">${g.playersLabel} · ${g.category}</p></div>`;
  const favBtn = card.querySelector<HTMLButtonElement>(".ogs-fav-btn")!;
  favBtn.onclick = (e) => {
    e.stopPropagation();
    hapticTap();
    onToggleFav(favBtn, card);
  };
  card.onclick = () => {
    hapticTap();
    onOpen();
  };
  return card;
}

export function openJoinSheet(cb: ShellCallbacks) {
  const sheet = $("joinSheet");
  sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><h2>Join a game</h2><button type="button" class="sheet-close-btn" aria-label="Close">×</button></div><p style="margin:0 0 12px;color:var(--text-secondary);font-size:13.5px">Paste an invite link or scan a friend’s QR code.</p><div class="sheet-field"><input id="joinLinkInput" type="text" placeholder="https://opengameshelf.org/...#live=..." autocomplete="off"></div><div class="launch-modes"><button type="button" id="joinOpenBtn" class="cta-gold">Open match</button><button type="button" id="joinScanBtn" class="launch-mode-btn secondary"><span>Scan QR code</span><span aria-hidden="true">⊞</span></button></div>`;
  sheet.querySelector<HTMLButtonElement>(".sheet-close-btn")!.onclick = closeAllSheets;
  openModalSheet("joinSheet");
  const openRaw = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.includes("carjam") && trimmed.includes("code=")) {
      closeAllSheets();
      const idx = trimmed.indexOf("?");
      const code = idx >= 0 ? new URLSearchParams(trimmed.slice(idx)).get("code") || undefined : undefined;
      cb.openCarJam({ mode: "single", code });
      return;
    }
    const fragment = trimmed.split("#").pop() || "";
    if (!/^(?:[dgt]1\.|e2\.|e3_|join[._]|live=)[A-Za-z0-9._-]+$/.test(fragment)) {
      showToast("Paste a complete game link first");
      return;
    }
    closeAllSheets();
    cb.openJoinFragment(fragment);
  };
  $("joinOpenBtn").onclick = () =>
    openRaw($<HTMLInputElement>("joinLinkInput").value);
  $("joinScanBtn").onclick = () => {
    closeAllSheets();
    openQrScanner(openRaw);
  };
}

export function openLaunchSheet(
  g: GameDef,
  cb: ShellCallbacks,
  opts?: { inGame?: boolean },
) {
  const inGame = Boolean(opts?.inGame);
  const prefs = readLibraryPrefs();
  const favSet = new Set(prefs.favorites);
  const sheet = $("launchSheet");
  const hasSeats = g.hasSeats;
  const seatHtml = hasSeats
    ? `<div class="sheet-field"><label for="launchSeats">Players</label><select id="launchSeats"><option value="2">2 players</option><option value="3">3 players</option><option value="4">4 players</option></select></div>`
    : "";
  const modeLabel: Record<string, string> = {
    solo: "Play solo",
    local: "Pass & play",
    mail: "By message",
    live: "Live",
    ble: "Bluetooth",
  };
  const rawModes =
    native && g.id === "duel"
      ? g.launchModes.filter((m) => m !== "mail")
      : g.launchModes;
  const baseModes: ("solo" | "local" | "mail" | "live" | "ble")[] =
    native && rawModes.includes("live")
      ? [...rawModes, "ble"]
      : [...rawModes];
  const orderedModes =
    (prefs.mode === "mail" || prefs.mode === "live" || prefs.mode === "ble") &&
    baseModes.includes(prefs.mode)
      ? [prefs.mode, ...baseModes.filter((m) => m !== prefs.mode)]
      : baseModes;
  const modesHtml = orderedModes
    .map((m, idx) => {
      return `<button type="button" class="launch-mode-btn${idx === 0 ? "" : " secondary"}" data-launch-mode="${m}"><span>${modeLabel[m]}</span><span aria-hidden="true">›</span></button>`;
    })
    .join("");
  const printHtml =
    !inGame && g.printable
      ? `<button type="button" id="launchPrintBtn" class="launch-mode-btn secondary"><span>${g.id === "car" ? "Print studio" : "Print"}</span><span aria-hidden="true">⎙</span></button>`
      : "";
  sheet.innerHTML = inGame
    ? `<div class="sheet-handle"></div><div class="sheet-head"><h2>New game · ${g.title}</h2><button type="button" class="sheet-close-btn" aria-label="Close">×</button></div>${seatHtml}<div class="launch-modes">${modesHtml}</div>`
    : `<div class="sheet-handle"></div><div class="ogs-card-art" data-palette="${g.palette}" style="border-radius:14px;margin-bottom:14px;border:1px solid var(--border-subtle)">${cardArt(g.artKey)}<button type="button" id="launchFavBtn" class="launch-fav-btn" aria-pressed="${favSet.has(g.id)}" aria-label="Toggle favorite">${favSet.has(g.id) ? "★" : "☆"}</button><button type="button" class="sheet-close-btn sheet-close-overlay" aria-label="Close">×</button></div><div class="sheet-head" style="margin-bottom:6px"><h2>${g.title}</h2><span style="font-size:12px;color:var(--text-secondary)">${g.playersLabel} · ${g.category}</span></div><p style="margin:0 0 12px;color:var(--text-secondary);font-size:13.5px">${g.desc}</p>${seatHtml}<div class="launch-modes">${modesHtml}${printHtml}</div>`;
  sheet.querySelector<HTMLButtonElement>(".sheet-close-btn")!.onclick = closeAllSheets;
  openModalSheet("launchSheet");

  const launchFavBtn = document.getElementById("launchFavBtn");
  if (launchFavBtn) {
    launchFavBtn.onclick = () => {
      const p = readLibraryPrefs();
      p.favorites = p.favorites.includes(g.id)
        ? p.favorites.filter((id) => id !== g.id)
        : [...p.favorites, g.id];
      saveLibraryPrefs(p);
      const on = p.favorites.includes(g.id);
      launchFavBtn.textContent = on ? "★" : "☆";
      launchFavBtn.setAttribute("aria-pressed", String(on));
      const shelfGrid = document.getElementById("shelfCards");
      if (shelfGrid) {
        const card = shelfGrid.querySelector<HTMLElement>(`.ogs-card[data-game="${g.id}"]`);
        if (card) {
          if (p.favoritesOnly && !on) {
            card.remove();
            const remaining = shelfGrid.querySelectorAll(".ogs-card").length;
            const countEl = document.getElementById("shelfCount");
            if (countEl) countEl.textContent = `${remaining} ${remaining === 1 ? "game" : "games"}`;
            const emptyEl = document.getElementById("shelfEmpty");
            if (remaining === 0) {
              shelfGrid.hidden = true;
              if (emptyEl) emptyEl.hidden = false;
            }
          } else {
            const favBtn = card.querySelector<HTMLButtonElement>(".ogs-fav-btn");
            if (favBtn) {
              favBtn.setAttribute("aria-pressed", String(on));
              favBtn.textContent = on ? "★" : "☆";
              favBtn.setAttribute("aria-label", `${on ? "Remove" : "Favorite"} ${g.title}`);
            }
          }
        }
        return;
      }
      const scrollY = window.scrollY;
      cb.rerender();
      window.scrollTo(0, scrollY);
    };
  }

  const seatSelect = document.getElementById("launchSeats") as HTMLSelectElement | null;
  const mailLaunchBtn = sheet.querySelector<HTMLButtonElement>('[data-launch-mode="mail"]');
  const syncCornerstoneMail = () => {
    if (g.id === "cornerstone" && seatSelect && mailLaunchBtn) {
      const over2 = Number(seatSelect.value) > 2;
      mailLaunchBtn.hidden = over2;
      mailLaunchBtn.disabled = over2;
    }
  };
  if (seatSelect) {
    seatSelect.onchange = syncCornerstoneMail;
    syncCornerstoneMail();
  }

  for (const btn of sheet.querySelectorAll<HTMLButtonElement>("[data-launch-mode]")) {
    btn.onclick = () => {
      const m = btn.dataset.launchMode as "solo" | "local" | "mail" | "live" | "ble";
      const seats = hasSeats
        ? Number($<HTMLSelectElement>("launchSeats").value)
        : g.seats[0];
      closeAllSheets();
      cb.launchGame(g.id, m, seats);
    };
  }
  const printBtn = document.getElementById("launchPrintBtn");
  if (printBtn) {
    printBtn.onclick = () => {
      closeAllSheets();
      if (g.id === "car") {
        cb.openCarJam({ mode: "bulk" });
      } else {
        openSheet(g.id, g.title);
      }
    };
  }
}

function getPlayCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const g of GAME_LIST) {
    if (g.id === "car") {
      try {
        const carStats = JSON.parse(
          localStorage.getItem("ogs:carjam:stats") || "null",
        );
        if (carStats && Number.isSafeInteger(carStats.solved) && carStats.solved > 0) {
          counts[g.id] = carStats.solved;
        }
      } catch {
        // ignore storage errors
      }
      continue;
    }
    const { count } = saves.stats(g.id);
    if (count > 0) counts[g.id] = count;
  }
  return counts;
}

function getFilteredGames(prefs: ReturnType<typeof readLibraryPrefs>): GameDef[] {
  const terms = prefs.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = GAME_LIST.filter((g) => {
    if (prefs.category && g.category !== prefs.category) return false;
    if (prefs.favoritesOnly && !prefs.favorites.includes(g.id)) return false;
    if (!available(g.action, prefs.mode, Number(prefs.players), native)) {
      return false;
    }
    if (terms.length) {
      const hay = `${g.title} ${g.category} ${g.playersLabel} ${g.desc} ${g.aliases || ""}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  return sortGames(
    filtered,
    prefs.sort ?? "featured",
    new Set(prefs.favorites),
    prefs.sort === "played" ? getPlayCounts() : undefined,
  );
}

function openFilterSheet(cb: ShellCallbacks) {
  const sheet = $("filterSheet");
  const categories = Array.from(new Set(GAME_LIST.map((g) => g.category))).sort();
  const renderSheet = () => {
    const prefs = readLibraryPrefs();
    const count = getFilteredGames(prefs).length;
    sheet.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><h2>Filters</h2><button type="button" id="sheetClearBtn" class="link-gold">Clear</button></div><div class="sheet-field" style="display:flex;align-items:center;justify-content:space-between;flex-direction:row"><span>Favorites only</span><button type="button" id="sheetFavToggle" class="toggle-track" role="switch" aria-checked="${prefs.favoritesOnly}" aria-label="Favorites only"><span class="toggle-thumb"></span></button></div><div class="sheet-field"><label for="sheetCategory">Category</label><select id="sheetCategory"><option value="">All categories</option>${categories.map((c) => `<option value="${c}"${prefs.category === c ? " selected" : ""}>${c}</option>`).join("")}</select></div><div class="sheet-field"><label for="sheetPlayers">Player count</label><select id="sheetPlayers"><option value="">Any count</option><option value="1"${prefs.players === "1" ? " selected" : ""}>Solo (1 player)</option><option value="2"${prefs.players === "2" ? " selected" : ""}>2 players</option><option value="3"${prefs.players === "3" ? " selected" : ""}>3 players</option><option value="4"${prefs.players === "4" ? " selected" : ""}>4 players</option></select></div><button type="button" id="sheetApplyBtn" class="cta-gold">Show ${count} ${count === 1 ? "game" : "games"}</button>`;
    $("sheetFavToggle").onclick = () => {
      const p = readLibraryPrefs();
      p.favoritesOnly = !p.favoritesOnly;
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender({ keepSheets: true });
    };
    $<HTMLSelectElement>("sheetCategory").onchange = (e) => {
      const p = readLibraryPrefs();
      p.category = (e.target as HTMLSelectElement).value;
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender({ keepSheets: true });
    };
    $<HTMLSelectElement>("sheetPlayers").onchange = (e) => {
      const p = readLibraryPrefs();
      p.players = (e.target as HTMLSelectElement).value;
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender({ keepSheets: true });
    };
    $("sheetClearBtn").onclick = () => {
      const p = readLibraryPrefs();
      p.favoritesOnly = false;
      p.category = "";
      p.players = "";
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender({ keepSheets: true });
    };
    $("sheetApplyBtn").onclick = closeAllSheets;
  };
  renderSheet();
  openModalSheet("filterSheet");
}

export function renderLibraryTab(container: HTMLElement, cb: ShellCallbacks) {
  const prefs = readLibraryPrefs();
  const favSet = new Set(prefs.favorites);
  const saveItems: { id: string; title: string; artKey: string; palette: string; meta: string; onResume: () => void; onDiscard: () => void }[] = [];

  for (const id of RESUMABLE_IDS) {
    if (pendingDiscard?.id === id) continue;
    const data = saves.load(id) as Record<string, unknown> | null;
    if (!data) continue;
    const g = gameById(id);
    if (!g) continue;
    const isSoloSave =
      g.seats[0] === 1 || data.mode === "solo" || data.vsAi === true;
    saveItems.push({
      id,
      title: g.title,
      artKey: g.artKey,
      palette: g.palette,
      meta:
        g.seats[0] === 1
          ? "Solo · In progress"
          : isSoloSave
            ? "Solo · vs Bot · In progress"
            : "Pass & play · In progress",
      onResume: () => cb.resumeGame(id, data),
      onDiscard: () => {
        flushPendingDiscard();
        pendingDiscard = {
          id,
          commit: () => saves.remove(id),
        };
        cb.rerender();
        showToast("Saved game discarded", "Undo", () => {
          pendingDiscard = null;
          cb.rerender();
        });
      },
    });
  }

  if (location.protocol !== "file:" && pendingDiscard?.id !== "car") {
    const savedCar = parked();
    if (savedCar && (savedCar.log || savedCar.peek)) {
      const g = gameById("car")!;
      saveItems.unshift({
        id: "car",
        title: g.title,
        artKey: g.artKey,
        palette: g.palette,
        meta: savedCar.log
          ? `Solo · ${savedCar.log.length / 2} moves`
          : "Solo · Solution viewed",
        onResume: () => {
          cb.openCarJam({ mode: "single", code: savedCar.code });
        },
        onDiscard: () => {
          flushPendingDiscard();
          pendingDiscard = {
            id: "car",
            commit: () => {
              try {
                localStorage.removeItem(carJamSlot);
              } catch {
                // ignore
              }
            },
          };
          cb.rerender();
          showToast("Saved game discarded", "Undo", () => {
            pendingDiscard = null;
            cb.rerender();
          });
        },
      });
    }
  }

  const favGames = GAME_LIST.filter((g) => favSet.has(g.id));
  const empty = saveItems.length === 0 && favGames.length === 0;

  const wrap = document.createElement("div");
  wrap.className = "tab-view";

  const savesSec = document.createElement("section");
  savesSec.innerHTML = `<div class="section-head"><h2>Continue Playing</h2><span class="count-pill">${saveItems.length}</span></div>`;
  if (saveItems.length === 0) {
    savesSec.insertAdjacentHTML(
      "beforeend",
      `<div class="empty-card"><p>No unfinished games yet.</p><button type="button" class="link-gold" id="libEmptyShelf">Pick one from the Shelf</button></div>`,
    );
    savesSec.querySelector("#libEmptyShelf")!.addEventListener("click", () => cb.switchTab("shelf"));
  } else {
    const list = document.createElement("div");
    list.className = "saves-list";
    for (const item of saveItems) {
      const row = document.createElement("div");
      row.className = "save-row";
      row.innerHTML = `<div class="save-thumb ogs-card-art" data-palette="${item.palette}">${cardArt(item.artKey)}</div><div class="save-info"><div class="save-title">${item.title}</div><div class="save-meta">${item.meta}</div></div><button type="button" class="save-resume">Resume</button><button type="button" class="save-discard" aria-label="Discard saved game">×</button>`;
      row.querySelector<HTMLButtonElement>(".save-resume")!.onclick = item.onResume;
      row.querySelector<HTMLButtonElement>(".save-discard")!.onclick = item.onDiscard;
      list.append(row);
    }
    savesSec.append(list);
  }
  wrap.append(savesSec);

  const favSec = document.createElement("section");
  favSec.innerHTML = `<div class="section-head"><h2>Favorites</h2><span id="libFavCount" class="count-pill">${favGames.length}</span></div>`;
  const favEmptyHtml = `<div class="empty-card"><p>Star your favorite games on the Shelf for quick access here.</p></div>`;
  if (favGames.length === 0) {
    favSec.insertAdjacentHTML("beforeend", favEmptyHtml);
  } else {
    const grid = document.createElement("div");
    grid.className = "ogs-grid";
    grid.id = "libFavGrid";
    for (const g of favGames) {
      grid.append(
        renderCompactCard(
          g,
          favSet,
          () => openLaunchSheet(g, cb),
          (_btn, card) => {
            const p = readLibraryPrefs();
            p.favorites = p.favorites.filter((id) => id !== g.id);
            saveLibraryPrefs(p);
            const nextCard = card.nextElementSibling as HTMLElement | null;
            const prevCard = card.previousElementSibling as HTMLElement | null;
            card.remove();
            const remaining = grid.querySelectorAll(".ogs-card").length;
            const countEl = document.getElementById("libFavCount");
            if (countEl) countEl.textContent = String(remaining);
            if (remaining === 0) {
              grid.remove();
              favSec.insertAdjacentHTML("beforeend", favEmptyHtml);
              document.getElementById("libJoinBtn")?.focus();
            } else {
              (nextCard || prevCard)?.querySelector<HTMLButtonElement>(".ogs-fav-btn")?.focus();
            }
          },
        ),
      );
    }
    favSec.append(grid);
  }
  wrap.append(favSec);

  if (empty) {
    const cta = document.createElement("button");
    cta.type = "button";
    cta.className = "cta-gold";
    cta.textContent = "Explore the Shelf →";
    cta.onclick = () => cb.switchTab("shelf");
    wrap.append(cta);
  }

  const joinSec = document.createElement("section");
  joinSec.innerHTML = `<button type="button" id="libJoinBtn" class="join-card"><span class="join-card-body"><span class="join-card-title">Join a game</span><span class="join-card-meta">Paste an invite or encrypted turn link</span></span><span class="join-card-chevron" aria-hidden="true">›</span></button>`;
  joinSec.querySelector<HTMLButtonElement>("#libJoinBtn")!.onclick = () => {
    hapticTap();
    openJoinSheet(cb);
  };
  wrap.append(joinSec);

  container.replaceChildren(wrap);
}

export function renderShelfTab(container: HTMLElement, cb: ShellCallbacks) {
  const prefs = readLibraryPrefs();
  const favSet = new Set(prefs.favorites);
  const today = daily();
  const last = streak();
  const streakCount = last && today.day - last.day <= 1 ? last.streak : 0;
  const dailyGame = gameById(today.id)?.title || "Daily";
  const sheetActive = prefs.favoritesOnly || Boolean(prefs.category) || Boolean(prefs.players);
  const filtered = getFilteredGames(prefs);

  const wrap = document.createElement("div");
  wrap.className = "tab-view";
  wrap.style.gap = "12px";
  wrap.innerHTML = `
    <div class="shelf-hero">
      <div>
        <small>Open Game Shelf / The collection</small>
        <h1>Game Shelf</h1>
        <p>Solve a puzzle on your own or bring a friend to the table. Pick a game and start playing.</p>
      </div>
      <div class="shelf-hero-art">${heroArt()}</div>
    </div>
    <div class="search-filter-row">
      <div class="search-wrap">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input id="shelfSearch" type="search" placeholder="Search titles or clues..." maxlength="150" autocomplete="off">
      </div>
      <button type="button" id="shelfFilterBtn" class="filter-icon-btn" aria-label="Filter games">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.2" fill="var(--bg-surface)"/><circle cx="15" cy="17" r="2.2" fill="var(--bg-surface)"/></svg>
        ${sheetActive ? '<span class="filter-dot" aria-hidden="true"></span>' : ""}
      </button>
    </div>
    <button type="button" id="dailyStrip" class="daily-strip">
      <span class="daily-left"><span class="daily-star" aria-hidden="true">★</span><span>Daily · <strong>${dailyGame}</strong></span></span>
      <span class="daily-right">${streakCount} streak ›</span>
    </button>
    <div class="mode-pills-row" role="group" aria-label="Play type">
      ${Object.entries(
        native
          ? {
              all: modes.all,
              solo: modes.solo,
              local: modes.local,
              ble: "Bluetooth",
              live: modes.live,
              mail: modes.mail,
            }
          : modes,
      )
        .map(
          ([id, label]) =>
            `<button type="button" class="mode-pill" data-mode="${id}" aria-pressed="${prefs.mode === id}">${label}</button>`,
        )
        .join("")}
    </div>
    <div class="shelf-count-row">
      <span id="shelfCount">${filtered.length} ${filtered.length === 1 ? "game" : "games"}</span>
      <div class="shelf-count-actions">
        ${sheetActive || prefs.mode !== "all" || prefs.q ? '<button type="button" id="shelfClearAll" class="link-gold">Clear filters</button>' : ""}
        <select id="shelfSort" class="shelf-sort-select" aria-label="Sort games">
          ${SHELF_SORT_OPTIONS.map((o) => `<option value="${o.id}"${(prefs.sort ?? "featured") === o.id ? " selected" : ""}>${o.label}</option>`).join("")}
        </select>
      </div>
    </div>
    <div id="shelfCards" class="ogs-grid"></div>
    <div id="shelfEmpty" class="empty-card" hidden><p>No games match your filters.</p></div>
  `;

  container.replaceChildren(wrap);

  const grid = $("shelfCards");
  const emptyEl = $("shelfEmpty");
  const shelfCount = $("shelfCount");

  const toggleShelfFav = (g: GameDef, btn: HTMLButtonElement, card: HTMLElement) => {
    const p = readLibraryPrefs();
    const isFav = !p.favorites.includes(g.id);
    p.favorites = isFav
      ? [...p.favorites, g.id]
      : p.favorites.filter((id) => id !== g.id);
    saveLibraryPrefs(p);
    btn.setAttribute("aria-pressed", String(isFav));
    btn.textContent = isFav ? "★" : "☆";
    btn.setAttribute("aria-label", `${isFav ? "Remove" : "Favorite"} ${g.title}`);
    if (p.sort === "favorites") {
      renderShelfCards(getFilteredGames(p), new Set(p.favorites));
      return;
    }
    if (p.favoritesOnly && !isFav) {
      const nextCard = card.nextElementSibling as HTMLElement | null;
      const prevCard = card.previousElementSibling as HTMLElement | null;
      card.remove();
      const remaining = grid.querySelectorAll(".ogs-card").length;
      shelfCount.textContent = `${remaining} ${remaining === 1 ? "game" : "games"}`;
      if (remaining === 0) {
        grid.hidden = true;
        emptyEl.hidden = false;
      } else {
        (nextCard || prevCard)?.querySelector<HTMLButtonElement>(".ogs-fav-btn")?.focus();
      }
    }
  };

  const renderShelfCards = (list: GameDef[], favs: Set<string>) => {
    shelfCount.textContent = `${list.length} ${list.length === 1 ? "game" : "games"}`;
    grid.replaceChildren();
    if (list.length === 0) {
      grid.hidden = true;
      emptyEl.hidden = false;
      return;
    }
    grid.hidden = false;
    emptyEl.hidden = true;
    for (const g of list) {
      grid.append(
        renderCompactCard(
          g,
          favs,
          () => openLaunchSheet(g, cb),
          (btn, card) => toggleShelfFav(g, btn, card),
        ),
      );
    }
  };

  const searchInput = $<HTMLInputElement>("shelfSearch");
  searchInput.value = prefs.q;
  searchInput.oninput = () => {
    const p = readLibraryPrefs();
    p.q = searchInput.value;
    saveLibraryPrefs(p);
    renderShelfCards(getFilteredGames(p), new Set(p.favorites));
  };

  $("dailyStrip").onclick = cb.openDaily;
  $("shelfFilterBtn").onclick = () => openFilterSheet(cb);
  for (const pill of wrap.querySelectorAll<HTMLButtonElement>(".mode-pill")) {
    pill.onclick = () => {
      const p = readLibraryPrefs();
      p.mode = pill.dataset.mode || "all";
      saveLibraryPrefs(p);
      cb.rerender();
    };
  }
  const sortSelect = $<HTMLSelectElement>("shelfSort");
  sortSelect.onchange = () => {
    hapticTap();
    const p = readLibraryPrefs();
    p.sort = sortSelect.value as ShelfSort;
    saveLibraryPrefs(p);
    renderShelfCards(getFilteredGames(p), new Set(p.favorites));
  };

  const clearBtn = document.getElementById("shelfClearAll");
  if (clearBtn) {
    clearBtn.onclick = () => {
      const p = readLibraryPrefs();
      p.mode = "all";
      p.q = "";
      p.category = "";
      p.players = "";
      p.favoritesOnly = false;
      saveLibraryPrefs(p);
      cb.rerender();
    };
  }

  renderShelfCards(filtered, favSet);
}

export function renderYouTab(container: HTMLElement, cb: ShellCallbacks) {
  let totalFinishes = 0;
  const rows: { title: string; label: string }[] = [];
  for (const g of GAME_LIST) {
    if (g.id === "car") continue;
    const { count, best } = saves.stats(g.id);
    totalFinishes += count;
    if (count > 0) {
      rows.push({
        title: g.title,
        label: `${count}${best ? " · best " + best + " moves" : ""}`,
      });
    }
  }
  try {
    const carStats = JSON.parse(localStorage.getItem("ogs:carjam:stats") || "null");
    if (carStats && Number.isSafeInteger(carStats.solved) && carStats.solved > 0) {
      totalFinishes += carStats.solved;
      rows.push({
        title: "Car Jam",
        label: `${carStats.solved} solved · ${carStats.optimal || 0} optimal`,
      });
    }
  } catch {
    // ignore
  }
  const today = daily();
  const last = streak();
  const curStreak = last && today.day - last.day <= 1 ? last.streak : 0;
  const bestGreen = saves.stats("solo").best;
  const userPrefs = readUserPrefs();

  const wrap = document.createElement("div");
  wrap.className = "tab-view";
  wrap.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-val">${totalFinishes}</div><div class="stat-label">Finishes</div></div>
      <div class="stat-card"><div class="stat-val" style="color:var(--text-primary)">${curStreak}</div><div class="stat-label">Streak</div></div>
      <div class="stat-card"><div class="stat-val" style="color:var(--accent-olive)">${bestGreen ?? "—"}</div><div class="stat-label">Best Green Light</div></div>
    </div>
    <section>
      <div class="section-head"><h2>Recorded Finishes</h2></div>
      <div class="group-list">
        ${rows.length ? rows.map((r) => `<div class="group-row"><span>${r.title}</span><small>${r.label}</small></div>`).join("") : '<div class="group-row"><small>No completed games recorded on this device yet.</small></div>'}
      </div>
    </section>
    <section>
      <div class="section-head"><h2>Data &amp; Backups</h2></div>
      <div class="group-list">
        <button type="button" id="youExport" class="group-row"><span>Export backup (.json)</span><span aria-hidden="true">↓</span></button>
        <button type="button" id="youImport" class="group-row"><span>Import backup (.json)</span><span aria-hidden="true">↑</span></button>
        <a id="youCarJamOffline" class="group-row" href="${carJamEntry()}"><span>Offline puzzle pack<br><small>Car Jam database</small></span><span class="badge-ready">${native ? "Included" : "Open ›"}</span></a>
      </div>
      <input type="file" id="youImportFile" accept="application/json,.json" hidden>
      <p style="margin:8px 4px 0;font-size:12px;color:var(--text-secondary)">Data stays on this device. No account or cloud recovery.</p>
    </section>
    <section>
      <div class="section-head"><h2>Preferences</h2></div>
      <div class="group-list">
        <div class="group-row"><span>Haptic feedback</span><button type="button" id="prefHaptics" class="toggle-track" role="switch" aria-checked="${userPrefs.haptics}" aria-label="Haptic feedback"><span class="toggle-thumb"></span></button></div>
        <div class="group-row"><span>Sound effects</span><button type="button" id="prefSound" class="toggle-track" role="switch" aria-checked="${userPrefs.sound}" aria-label="Sound effects"><span class="toggle-thumb"></span></button></div>
      </div>
    </section>
    <section>
      <div class="section-head"><h2>Sync Passphrase</h2><span class="count-pill" id="syncPassBadge">${userPrefs.syncPassphrase ? "On" : "Off"}</span></div>
      <div class="group-list turn-card">
        <label class="turn-field" for="prefSyncPass">
          <span>Passphrase for By message recovery</span>
          <input id="prefSyncPass" type="password" placeholder="Optional" autocomplete="off">
        </label>
        <div class="turn-actions">
          <button type="button" id="prefSyncSave">Save</button>
          <button type="button" id="prefSyncClear" class="alt">Clear</button>
        </div>
      </div>
      <p style="margin:8px 4px 0;font-size:12px;color:var(--text-secondary)">Optional. Embeds an encrypted copy of your match keys in By message links so you can open them on any device with your passphrase.</p>
    </section>
    <section>
      <div class="section-head"><h2>Live Relay (TURN)</h2><span class="count-pill" id="turnStatusBadge">${userPrefs.turnUrl ? "Configured" : "Off"}</span></div>
      <div class="group-list turn-card">
        <label class="turn-field" for="prefTurnUrl">
          <span>TURN or credential URL</span>
          <input id="prefTurnUrl" type="url" inputmode="url" placeholder="turn:host:3478 or https://…workers.dev" autocomplete="off" spellcheck="false">
        </label>
        <label class="turn-field" for="prefTurnUser">
          <span>Username <small>(static TURN only)</small></span>
          <input id="prefTurnUser" type="text" placeholder="Optional" autocomplete="off" spellcheck="false">
        </label>
        <label class="turn-field" for="prefTurnCred">
          <span>Credential <small>(static TURN only)</small></span>
          <input id="prefTurnCred" type="password" placeholder="Optional" autocomplete="off">
        </label>
        <div class="turn-actions">
          <button type="button" id="prefTurnSave">Save</button>
          <button type="button" id="prefTurnClear" class="alt">Clear</button>
        </div>
      </div>
      <p style="margin:8px 4px 0;font-size:12px;color:var(--text-secondary)">Optional. Helps Live games connect through VPNs, Tailscale, or strict mobile networks. Stored only on this device.</p>
    </section>
    <section>
      <div class="section-head"><h2>Smart Display (Cast)</h2><span class="count-pill" id="castStatusBadge">${userPrefs.castAppId ? "Configured" : "Off"}</span></div>
      <div class="group-list turn-card">
        <label class="turn-field" for="prefCastAppId">
          <span>Google Cast App ID</span>
          <input id="prefCastAppId" type="text" placeholder="Optional (for Nest Hub)" autocomplete="off" spellcheck="false">
        </label>
        <div class="turn-actions">
          <button type="button" id="prefCastSave">Save</button>
          <button type="button" id="prefCastClear" class="alt">Clear</button>
          <button type="button" id="prefCastOpen" class="alt">Open Cast</button>
        </div>
      </div>
      <p style="margin:8px 4px 0;font-size:12px;color:var(--text-secondary)">Optional. Enables native Cast to Nest Hub with Custom Web Receiver <code>opengameshelf.org/cast-receiver.html</code>. Display Links work without an App ID.</p>
    </section>
    <section>
      <div class="section-head"><h2>About</h2></div>
      <div class="group-list">
        <div class="group-row"><span>Open Game Shelf</span><small>v1.0.0</small></div>
        <div class="group-row"><span>License</span><small>GPL-3.0-or-later</small></div>
        <a class="group-row" href="https://opengameshelf.org" target="_blank" rel="noopener noreferrer"><span>Website</span><small>opengameshelf.org ↗</small></a>
      </div>
    </section>
  `;

  container.replaceChildren(wrap);

  const carJamLink = document.getElementById("youCarJamOffline");
  if (carJamLink) {
    carJamLink.onclick = (e) => {
      e.preventDefault();
      cb.openCarJam({ mode: "single" });
    };
  }

  $("youExport").onclick = () => {
    try {
      const json = exportBackupJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `opengameshelf-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast("Backup exported");
    } catch {
      showToast("Could not export backup");
    }
  };

  const fileInput = $<HTMLInputElement>("youImportFile");
  $("youImport").onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    if (!confirm("Overwrite matching local saves and preferences with this backup?")) return;
    try {
      const count = importBackupJson(await file.text());
      cb.rerender();
      showToast(`Restored ${count} entries`);
    } catch {
      showToast("Invalid backup file");
    }
  };

  $("prefHaptics").onclick = () => {
    const p = readUserPrefs();
    p.haptics = !p.haptics;
    saveUserPrefs(p);
    $("prefHaptics").setAttribute("aria-checked", String(p.haptics));
    if (p.haptics) hapticTap();
  };
  $("prefSound").onclick = () => {
    const p = readUserPrefs();
    p.sound = !p.sound;
    saveUserPrefs(p);
    $("prefSound").setAttribute("aria-checked", String(p.sound));
    if (p.sound) playTap();
  };

  const syncPassEl = $<HTMLInputElement>("prefSyncPass");
  syncPassEl.value = userPrefs.syncPassphrase || "";
  $("prefSyncSave").onclick = () => {
    const p = readUserPrefs();
    p.syncPassphrase = syncPassEl.value.trim();
    saveUserPrefs(p);
    $("syncPassBadge").textContent = p.syncPassphrase ? "On" : "Off";
    showToast(p.syncPassphrase ? "Sync passphrase saved" : "Sync passphrase cleared");
  };
  $("prefSyncClear").onclick = () => {
    const p = readUserPrefs();
    p.syncPassphrase = "";
    saveUserPrefs(p);
    syncPassEl.value = "";
    $("syncPassBadge").textContent = "Off";
    showToast("Sync passphrase cleared");
  };

  const turnUrlEl = $<HTMLInputElement>("prefTurnUrl");
  const turnUserEl = $<HTMLInputElement>("prefTurnUser");
  const turnCredEl = $<HTMLInputElement>("prefTurnCred");
  turnUrlEl.value = userPrefs.turnUrl || "";
  turnUserEl.value = userPrefs.turnUsername || "";
  turnCredEl.value = userPrefs.turnCredential || "";

  $("prefTurnSave").onclick = () => {
    const p = readUserPrefs();
    p.turnUrl = turnUrlEl.value.trim();
    p.turnUsername = turnUserEl.value.trim();
    p.turnCredential = turnCredEl.value.trim();
    saveUserPrefs(p);
    $("turnStatusBadge").textContent = p.turnUrl ? "Configured" : "Off";
    showToast(p.turnUrl ? "TURN relay saved" : "TURN relay cleared");
  };
  $("prefTurnClear").onclick = () => {
    const p = readUserPrefs();
    p.turnUrl = "";
    p.turnUsername = "";
    p.turnCredential = "";
    saveUserPrefs(p);
    turnUrlEl.value = "";
    turnUserEl.value = "";
    turnCredEl.value = "";
    $("turnStatusBadge").textContent = "Off";
    showToast("TURN relay cleared");
  };

  const castIdEl = $<HTMLInputElement>("prefCastAppId");
  castIdEl.value = userPrefs.castAppId || "";
  $("prefCastSave").onclick = () => {
    const p = readUserPrefs();
    p.castAppId = castIdEl.value.trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    saveUserPrefs(p);
    castIdEl.value = p.castAppId;
    if (p.castAppId) syncNativeCastAppId(p.castAppId);
    $("castStatusBadge").textContent = p.castAppId ? "Configured" : "Off";
    showToast(p.castAppId ? "Cast App ID saved" : "Cast App ID cleared");
  };
  $("prefCastClear").onclick = () => {
    const p = readUserPrefs();
    p.castAppId = "";
    saveUserPrefs(p);
    castIdEl.value = "";
    $("castStatusBadge").textContent = "Off";
    showToast("Cast App ID cleared");
  };
  $("prefCastOpen").onclick = () => openCastSheet();
}
