import { cardArt, heroArt } from "../library/art.js";
import { available, daily, modes } from "../engine/play";
import { parked, slot as carJamSlot } from "../carjam/parking";
import { carJamEntry, native } from "../platform";
import { openSheet } from "../paper";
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
} from "./storage";

export type TabId = "library" | "shelf" | "you";

export type GameDef = {
  id: string;
  artKey: string;
  action: string;
  title: string;
  category: string;
  playersLabel: string;
  seats: number[];
  palette:
    | "olive"
    | "teal"
    | "rust"
    | "gold"
    | "plum"
    | "slate"
    | "crimson"
    | "lavender";
  desc: string;
  printable?: boolean;
  aliases?: string;
  launchModes: ("solo" | "local" | "mail" | "live" | "ble")[];
};

// Balanced 8-palette assignment (2 games per palette):
// Olive: Green Light, Pebble Banks | Teal: Echo Fleet, Tide Vault
// Rust: Triplet, Mine Trail        | Gold: High Five, Snakes & Ladders
// Plum: Twelve, Edge Market        | Slate: Dial Lock, Salvo Fleet
// Crimson: Car Jam, Word Compass   | Lavender: Orbit Lines, Veil Run
export const GAME_LIST: readonly GameDef[] = [
  {
    id: "dice",
    artKey: "dice",
    action: "dice",
    title: "High Five",
    category: "Dice",
    playersLabel: "2–4P",
    seats: [2, 3, 4],
    palette: "gold",
    desc: "Roll up to three times. Hold dice and bank one row each turn. Includes Quick (6) and Classic (13).",
    printable: true,
    aliases: "yahtzee dice scorecard",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "car",
    artKey: "car-jam",
    action: "a",
    title: "Car Jam",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    palette: "crimson",
    desc: "Slide vehicles on a 6×6 grid to free the target car. Includes QR cards & print studio.",
    printable: true,
    aliases: "rush hour traffic puzzle",
    launchModes: ["solo"],
  },
  {
    id: "draft",
    artKey: "draft",
    action: "draft",
    title: "Twelve",
    category: "Numbers",
    playersLabel: "Solo",
    seats: [1],
    palette: "plum",
    desc: "Pick three cards per hand. Hit exactly 12 for 10 points without busting.",
    printable: true,
    aliases: "daily sum cards",
    launchModes: ["solo"],
  },
  {
    id: "sonar",
    artKey: "sonar",
    action: "sonar",
    title: "Echo Fleet",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    palette: "teal",
    desc: "Find three hidden vessels using row and column sonar echoes.",
    printable: true,
    aliases: "daily battleship sonar",
    launchModes: ["solo"],
  },
  {
    id: "triplet",
    artKey: "triplet",
    action: "local",
    title: "Triplet",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    palette: "rust",
    desc: "Claim three in a row on a 4×4 board. Diagonals count.",
    printable: true,
    aliases: "tic tac toe three",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "race",
    artKey: "race",
    action: "race",
    title: "Snakes & Ladders",
    category: "Classic",
    playersLabel: "2–4P",
    seats: [2, 3, 4],
    palette: "gold",
    desc: "36-space race across ladders and snakes with bounce-back overshoots.",
    printable: true,
    aliases: "chutes race board",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "duel",
    artKey: "tide-vault",
    action: "duel",
    title: "Tide Vault",
    category: "Bluffing",
    playersLabel: "2P",
    seats: [2],
    palette: "teal",
    desc: "Spend six pearls over three hidden bidding rounds. Both lock before revealing.",
    printable: true,
    aliases: "pearls bid auction",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "salvo",
    artKey: "salvo",
    action: "salvo",
    title: "Salvo Fleet",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    palette: "slate",
    desc: "Hide your 6×6 fleet and trade encrypted salvos by message or pass & play.",
    aliases: "naval battleship salvo",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "pebbles",
    artKey: "pebbles",
    action: "pebbles",
    title: "Pebble Banks",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    palette: "olive",
    desc: "Take stones from one bank each turn. Take the last stone to win.",
    printable: true,
    aliases: "nim mancala stones",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "edges",
    artKey: "edges",
    action: "edges",
    title: "Edge Market",
    category: "Drafting",
    playersLabel: "2P",
    seats: [2],
    palette: "plum",
    desc: "Claim a card from either end of the row. Highest total wins.",
    printable: true,
    aliases: "cards trade draft",
    launchModes: ["local", "mail", "live"],
  },
  {
    id: "solo",
    artKey: "green-light",
    action: "solo",
    title: "Green Light",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    palette: "olive",
    desc: "Turn every light green in as few moves as possible across 6 junctions.",
    printable: true,
    aliases: "lights out switches",
    launchModes: ["solo"],
  },
  {
    id: "trail",
    artKey: "trail",
    action: "trail",
    title: "Mine Trail",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    palette: "rust",
    desc: "Cross from the top row to the bottom while dodging hidden mines.",
    printable: true,
    aliases: "minesweeper sweep",
    launchModes: ["solo"],
  },
  {
    id: "words",
    artKey: "words",
    action: "words",
    title: "Word Compass",
    category: "Word",
    playersLabel: "Solo",
    seats: [1],
    palette: "crimson",
    desc: "Find the 4-letter word in eight guesses with directional alphabet hints.",
    printable: true,
    aliases: "letters spelling wordle",
    launchModes: ["solo"],
  },
  {
    id: "digits",
    artKey: "digits",
    action: "digits",
    title: "Dial Lock",
    category: "Logic",
    playersLabel: "Solo",
    seats: [1],
    palette: "slate",
    desc: "Crack four digits in six guesses with higher/lower feedback.",
    printable: true,
    aliases: "mastermind code safe",
    launchModes: ["solo"],
  },
  {
    id: "orbit",
    artKey: "orbit",
    action: "orbit",
    title: "Orbit Lines",
    category: "Puzzle",
    playersLabel: "Solo",
    seats: [1],
    palette: "lavender",
    desc: "Connect constellation paths across four challenges with shareable results.",
    printable: true,
    aliases: "stars space",
    launchModes: ["solo"],
  },
  {
    id: "veil",
    artKey: "veil",
    action: "veil",
    title: "Veil Run",
    category: "Strategy",
    playersLabel: "2P",
    seats: [2],
    palette: "lavender",
    desc: "Six-leg hidden-route duel. Pass the phone before setting traps.",
    printable: true,
    aliases: "traps hidden route",
    launchModes: ["local"],
  },
];

const RESUMABLE_IDS = [
  "solo",
  "triplet",
  "race",
  "dice",
  "pebbles",
  "edges",
  "sonar",
  "trail",
  "words",
  "digits",
  "draft",
];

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
  onNewGame?: () => void;
  onPrint?: () => void;
  onBack: () => void;
}) {
  const sheet = $("overflowSheet");
  const rows: string[] = [];
  if (opts.onNewGame) {
    rows.push(
      `<button type="button" id="ovNewGame" class="launch-mode-btn secondary"><span>New game</span><span aria-hidden="true">↻</span></button>`,
    );
  }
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
  const newBtn = document.getElementById("ovNewGame");
  if (newBtn && opts.onNewGame) {
    newBtn.onclick = () => {
      closeAllSheets();
      opts.onNewGame!();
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

function gameById(id: string): GameDef | undefined {
  return GAME_LIST.find((g) => g.id === id);
}

export type ShellCallbacks = {
  switchTab: (tab: TabId) => void;
  launchGame: (
    gameId: string,
    mode: "solo" | "local" | "mail" | "live" | "ble",
    seats?: number,
  ) => void;
  resumeGame: (gameId: string, data: Record<string, unknown>) => void;
  openDaily: () => void;
  openJoinFragment: (fragment: string) => void;
  rerender: () => void;
};

function renderCompactCard(
  g: GameDef,
  favs: Set<string>,
  onOpen: () => void,
  onToggleFav: () => void,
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
    onToggleFav();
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
      location.href = carJamEntry() + (idx >= 0 ? trimmed.slice(idx) : "");
      return;
    }
    const fragment = trimmed.split("#").pop() || "";
    if (!/^(?:[dgt]1\.|e2\.|join[._]|live=)[A-Za-z0-9._-]+$/.test(fragment)) {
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

export function openLaunchSheet(g: GameDef, cb: ShellCallbacks) {
  const prefs = readLibraryPrefs();
  const favSet = new Set(prefs.favorites);
  const sheet = $("launchSheet");
  const hasSeats = g.id === "race" || g.id === "dice";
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
  const baseModes: ("solo" | "local" | "mail" | "live" | "ble")[] =
    native && g.launchModes.includes("live")
      ? [...g.launchModes, "ble"]
      : [...g.launchModes];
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
  const printHtml = g.printable
    ? `<button type="button" id="launchPrintBtn" class="launch-mode-btn secondary"><span>${g.id === "car" ? "Print studio" : "Print"}</span><span aria-hidden="true">⎙</span></button>`
    : "";
  sheet.innerHTML = `<div class="sheet-handle"></div><div class="ogs-card-art" data-palette="${g.palette}" style="border-radius:14px;margin-bottom:14px;border:1px solid var(--border-subtle)">${cardArt(g.artKey)}<button type="button" id="launchFavBtn" class="launch-fav-btn" aria-pressed="${favSet.has(g.id)}" aria-label="Toggle favorite">${favSet.has(g.id) ? "★" : "☆"}</button><button type="button" class="sheet-close-btn sheet-close-overlay" aria-label="Close">×</button></div><div class="sheet-head" style="margin-bottom:6px"><h2>${g.title}</h2><span style="font-size:12px;color:var(--text-secondary)">${g.playersLabel} · ${g.category}</span></div><p style="margin:0 0 12px;color:var(--text-secondary);font-size:13.5px">${g.desc}</p>${seatHtml}<div class="launch-modes">${modesHtml}${printHtml}</div>`;
  sheet.querySelector<HTMLButtonElement>(".sheet-close-btn")!.onclick = closeAllSheets;
  openModalSheet("launchSheet");

  $("launchFavBtn").onclick = () => {
    const p = readLibraryPrefs();
    p.favorites = p.favorites.includes(g.id)
      ? p.favorites.filter((id) => id !== g.id)
      : [...p.favorites, g.id];
    saveLibraryPrefs(p);
    const on = p.favorites.includes(g.id);
    $("launchFavBtn").textContent = on ? "★" : "☆";
    $("launchFavBtn").setAttribute("aria-pressed", String(on));
    cb.rerender();
  };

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
        location.href = carJamEntry() + "?mode=print";
      } else {
        openSheet(g.id, g.title);
      }
    };
  }
}

function getFilteredGames(prefs: ReturnType<typeof readLibraryPrefs>): GameDef[] {
  const terms = prefs.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return GAME_LIST.filter((g) => {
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
      cb.rerender();
    };
    $<HTMLSelectElement>("sheetCategory").onchange = (e) => {
      const p = readLibraryPrefs();
      p.category = (e.target as HTMLSelectElement).value;
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender();
    };
    $<HTMLSelectElement>("sheetPlayers").onchange = (e) => {
      const p = readLibraryPrefs();
      p.players = (e.target as HTMLSelectElement).value;
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender();
    };
    $("sheetClearBtn").onclick = () => {
      const p = readLibraryPrefs();
      p.favoritesOnly = false;
      p.category = "";
      p.players = "";
      saveLibraryPrefs(p);
      renderSheet();
      cb.rerender();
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
    saveItems.push({
      id,
      title: g.title,
      artKey: g.artKey,
      palette: g.palette,
      meta: g.seats[0] === 1 ? "Solo · In progress" : "Pass & play · In progress",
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
          location.href = carJamEntry() + "?code=" + encodeURIComponent(savedCar.code);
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
  favSec.innerHTML = `<div class="section-head"><h2>Favorites</h2><span class="count-pill">${favGames.length}</span></div>`;
  if (favGames.length === 0) {
    favSec.insertAdjacentHTML(
      "beforeend",
      `<div class="empty-card"><p>Star your favorite games on the Shelf for quick access here.</p></div>`,
    );
  } else {
    const grid = document.createElement("div");
    grid.className = "ogs-grid";
    for (const g of favGames) {
      grid.append(
        renderCompactCard(
          g,
          favSet,
          () => openLaunchSheet(g, cb),
          () => {
            const p = readLibraryPrefs();
            p.favorites = p.favorites.filter((id) => id !== g.id);
            saveLibraryPrefs(p);
            cb.rerender();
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
      ${sheetActive || prefs.mode !== "all" || prefs.q ? '<button type="button" id="shelfClearAll" class="link-gold">Clear filters</button>' : ""}
    </div>
    <div id="shelfCards" class="ogs-grid"></div>
  `;

  container.replaceChildren(wrap);

  const searchInput = $<HTMLInputElement>("shelfSearch");
  searchInput.value = prefs.q;
  searchInput.oninput = () => {
    const p = readLibraryPrefs();
    p.q = searchInput.value;
    saveLibraryPrefs(p);
    const list = getFilteredGames(p);
    $("shelfCount").textContent = `${list.length} ${list.length === 1 ? "game" : "games"}`;
    const grid = $("shelfCards");
    grid.replaceChildren();
    for (const g of list) {
      grid.append(
        renderCompactCard(
          g,
          new Set(p.favorites),
          () => openLaunchSheet(g, cb),
          () => {
            const np = readLibraryPrefs();
            np.favorites = np.favorites.includes(g.id)
              ? np.favorites.filter((id) => id !== g.id)
              : [...np.favorites, g.id];
            saveLibraryPrefs(np);
            cb.rerender();
          },
        ),
      );
    }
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

  const grid = $("shelfCards");
  if (filtered.length === 0) {
    grid.outerHTML = `<div class="empty-card"><p>No games match your filters.</p></div>`;
  } else {
    for (const g of filtered) {
      grid.append(
        renderCompactCard(
          g,
          favSet,
          () => openLaunchSheet(g, cb),
          () => {
            const p = readLibraryPrefs();
            p.favorites = p.favorites.includes(g.id)
              ? p.favorites.filter((id) => id !== g.id)
              : [...p.favorites, g.id];
            saveLibraryPrefs(p);
            cb.rerender();
          },
        ),
      );
    }
  }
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
        <a class="group-row" href="${carJamEntry()}"><span>Offline puzzle pack<br><small>Car Jam database</small></span><span class="badge-ready">${native ? "Included" : "Open ›"}</span></a>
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
      <div class="section-head"><h2>About</h2></div>
      <div class="group-list">
        <div class="group-row"><span>Open Game Shelf</span><small>v1.0.0</small></div>
        <div class="group-row"><span>License</span><small>GPL-3.0-or-later</small></div>
        <a class="group-row" href="https://opengameshelf.org" target="_blank" rel="noopener noreferrer"><span>Website</span><small>opengameshelf.org ↗</small></a>
      </div>
    </section>
  `;

  container.replaceChildren(wrap);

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
}
