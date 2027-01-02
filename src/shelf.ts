import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { paths, gameAt } from "./pages";
import { openSheet } from "./paper";
import { OGS_COMPACT_LOCKUP_SVG, OGS_LOCKUP_SVG } from "./brand";
import { GAME_REGISTRY, getGame } from "./games/registry";
import {
  clearGameMenu,
  getGameMenu,
  registerGameMenu,
} from "./shell/gameMenu";
import {
  closeAllSheets,
  openLaunchSheet,
  openOverflowSheet,
  openRulesSheet,
  renderLibraryTab,
  renderShelfTab,
  renderYouTab,
  type ShellCallbacks,
  type TabId,
} from "./shell/views";
import Games from "./expansion/Games";
import type { OrbitSaveData } from "./expansion/OrbitLines";
import type { VeilSaveData } from "./expansion/VeilRun";
import Duel, { type DuelSaveData } from "./duel/Duel";
import Salvo, { type SalvoSaveData } from "./duel/SalvoGame";
import SudokuGame from "./games/sudoku/SudokuGame";
import type { SudokuSave } from "./games/sudoku/engine";
import NonogramGame from "./games/nonogram/NonogramGame";
import type { NonogramSave } from "./games/nonogram/engine";
import SpiderGame from "./games/spider/SpiderGame";
import type { SpiderSave } from "./games/spider/engine";
import NumMatchGame from "./games/nummatch/NumMatchGame";
import type { NumMatchSave } from "./games/nummatch/engine";
import FlowGame from "./games/flow/FlowGame";
import type { FlowSave } from "./games/flow/engine";
import Connect4Game from "./games/connect4/Connect4Game";
import type { Connect4Save } from "./games/connect4/engine";
import ChessGame, { type ChessSave } from "./games/chess/ChessGame";
import CornerstoneGame, { type CornerstoneSave } from "./games/cornerstone/CornerstoneGame";
import { Table } from "./App";
import { RuleTable } from "./RuleTable";
import { play as match, rules, daily } from "./engine/play";
import { crypt, decodeUtf8, enc, pack, random, unpack } from "./crypto/legacy";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  openEnvelope,
  PassphraseRequiredError,
  peekEnvelopeMeta,
} from "./crypto/envelope";
import { initNativeLinks } from "./platform";
import {
  clearCastGame,
  publishCastSnapshot,
  syncNativeCastAppId,
} from "./cast/sender";
import { readUserPrefs } from "./shell/storage";
import {
  $,
  bumpEpoch,
  checkpoint,
  clear,
  epoch,
  fail,
  keyButton,
  link,
  output,
  rematch,
  saves,
  setRoot,
  show,
  view,
} from "./shelf/dom";
import { challenge, solo } from "./shelf/solo";
import { localTriplet, mail, mailV2, replay } from "./shelf/triplet";
import { live, parseInvite } from "./shelf/webrtc";
import { bleRoom, liveRoom } from "./shelf/live";
import { parseLiveFragment, type LiveTransport } from "./transport/types";

const catalog: Record<string, [string, string, string]> = Object.fromEntries(
  GAME_REGISTRY.map((g) => [g.id, [g.title, g.rulesText, "◆"]]),
);

let shelfRendered = false;
let activeTab: TabId = "library";

function syncTabChrome(inGame: boolean) {
  document.body.classList.toggle("in-game", inGame);
  const homeBtn = $("home");
  if (inGame) {
    const label = activeTab === "shelf" ? "Shelf" : "Library";
    homeBtn.setAttribute("aria-label", `Back to ${label}`);
  } else {
    delete document.body.dataset.gamePalette;
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
    const active = el.dataset.tab === activeTab;
    el.setAttribute("aria-current", active ? "page" : "false");
  }
}

function enter(id: string, seed?: number) {
  const fromShelf = shelfRendered;
  shelfRendered = false;
  clearGameMenu();
  closeAllSheets();
  syncTabChrome(true);
  const gameDef = getGame(id);
  const title = gameDef?.title || catalog[id]?.[0] || id;
  const rulesCopy =
    gameDef?.rulesText ||
    gameDef?.desc ||
    catalog[id]?.[1] ||
    "Play directly in your browser or by sharing encrypted links.";
  document.title = title + " · Open Game Shelf";
  document.body.dataset.gamePalette = gameDef?.palette || "gold";
  $("gameStripTitle").textContent = title;
  publishCastSnapshot({
    kind: "generic",
    gameId: id,
    title,
    palette: gameDef?.palette || "gold",
    status: "In progress",
  });
  const openRules = () => {
    const override = getGameMenu();
    openRulesSheet(override?.title || title, override?.rulesText || rulesCopy);
  };
  const openOverflow = () => {
    const override = getGameMenu();
    const activeTitle = override?.title || title;
    const isPrintable = gameDef ? gameDef.printable : (override?.printable ?? true);
    const hasModeOrSeatChoice = Boolean(
      gameDef && (gameDef.launchModes.length > 1 || gameDef.hasSeats),
    );
    openOverflowSheet({
      title: activeTitle,
      printable: isPrintable,
      extraActions: override?.extraActions,
      onNewGame: hasModeOrSeatChoice
        ? () => openLaunchSheet(gameDef!, shellCallbacks, { inGame: true })
        : (override?.onNewGame ?? (() => shellCallbacks.launchGame(id, "solo"))),
      onPrint: override?.onPrint ?? (() => openSheet(id, activeTitle, seed)),
      onBack: override?.onBack ?? home,
    });
  };
  $("rulesBtn").onclick = openRules;
  $("overflowBtn").onclick = openOverflow;
  const dRules = document.getElementById("desktopRules");
  if (dRules) dRules.onclick = openRules;
  const dOverflow = document.getElementById("desktopOverflow");
  if (dOverflow) dOverflow.onclick = openOverflow;
  const dBack = document.getElementById("desktopBack");
  if (dBack) {
    const label = activeTab === "shelf" ? "Shelf" : "Library";
    dBack.textContent = `‹ ${label}`;
    dBack.setAttribute("aria-label", `Back to ${label}`);
    dBack.onclick = home;
  }
  const paperBtn = $("paper");
  paperBtn.hidden = !(gameDef?.printable ?? true);
  paperBtn.onclick = () => {
    const override = getGameMenu();
    if (override?.onPrint) override.onPrint();
    else openSheet(id, override?.title || title, seed);
  };
  if (
    location.protocol === "file:" ||
    location.pathname.endsWith("portable.html")
  ) {
    return;
  }
  const path = "/" + paths[id] + "/";
  if (fromShelf || (!gameAt(location.pathname) && !location.hash)) {
    history.pushState(null, "", path);
  } else if (location.pathname !== path) {
    history.replaceState(null, "", path + location.hash);
  }
}

function panel(id: string, mode: string) {
  const gameDef = getGame(id);
  const title = gameDef?.title || catalog[id]?.[0] || id;
  const desc = gameDef?.rulesText || catalog[id]?.[1] || "";
  show(
    `<div class=play><small>${mode}</small><h2>${title}</h2><p>${desc}</p><div id=panel></div><section id=send></section><div id=extra></div></div>`,
  );
}

function duel(
  mode: "local" | "mail" | "live" | "solo",
  props: {
    host?: boolean;
    channel?: RTCDataChannel;
    transport?: LiveTransport;
    fragment?: string;
    saved?: DuelSaveData;
    onDone?: () => void;
  } = {},
) {
  enter("duel");
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  const canSave = mode === "local" || mode === "solo";
  r.render(
    createElement(Duel, {
      mode,
      vsAi: mode === "solo",
      ...props,
      onSave: canSave ? (d) => checkpoint("duel", d as unknown as Record<string, unknown>) : undefined,
      onClearSave: canSave ? () => saves.remove("duel") : undefined,
      onDone: props.onDone ?? (() => saves.finish("duel")),
    }),
  );
}

function salvo(
  mode: "local" | "mail" | "live" | "solo",
  props: {
    host?: boolean;
    transport?: LiveTransport;
    fragment?: string;
    saved?: SalvoSaveData;
    onDone?: () => void;
  } = {},
) {
  enter("salvo");
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  const canSave = mode === "local" || mode === "solo";
  r.render(
    createElement(Salvo, {
      mode,
      vsAi: mode === "solo",
      host: props.host,
      transport: props.transport,
      fragment: props.fragment,
      saved: props.saved,
      onSave: canSave ? (d) => checkpoint("salvo", d as unknown as Record<string, unknown>) : undefined,
      onClearSave: canSave ? () => saves.remove("salvo") : undefined,
      onDone: props.onDone ?? (() => saves.finish("salvo")),
    }),
  );
}

function expansion(
  id: "orbit" | "veil",
  level = 1,
  mode: "local" | "solo" = "local",
  saved?: OrbitSaveData | VeilSaveData,
) {
  enter(id);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(Games, {
      id,
      level,
      mode,
      vsAi: mode === "solo",
      saved,
      onSave: (d) => checkpoint(id, d as unknown as Record<string, unknown>),
      onClearSave: () => saves.remove(id),
      onFinish: () => saves.finish(id),
    }),
  );
}

function openCarJam(opts: { mode?: "single" | "bulk"; code?: string } = {}) {
  enter("car");
  const token = bumpEpoch();
  show('<div id="panel" class="carjam-spa-host"></div>');
  void import("./carjam/App")
    .then(({ default: CarJamApp }) => {
      if (token !== epoch) return;
      const panelEl = document.getElementById("panel");
      if (!panelEl) return;
      const r = createRoot(panelEl);
      setRoot(r);
      r.render(
        createElement(CarJamApp, {
          embedded: true,
          initialMode: opts.mode,
          initialCode: opts.code,
          onRegisterMenu: (cfg) => registerGameMenu(cfg),
          onBack: home,
        }),
      );
    })
    .catch(() => {
      if (token === epoch) {
        fail("Could not load Car Jam.");
      }
    });
}

function mountSudoku(seed = 1, saved?: SudokuSave) {
  enter("sudoku", seed);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(SudokuGame, {
      seed,
      saved,
      onSave: (s) => checkpoint("sudoku", s as unknown as Record<string, unknown>),
      onDone: () => saves.finish("sudoku"),
    }),
  );
}

function mountNonogram(seed = 1, saved?: NonogramSave) {
  enter("nonogram", seed);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(NonogramGame, {
      seed,
      saved,
      onSave: (s) => checkpoint("nonogram", s as unknown as Record<string, unknown>),
      onDone: () => saves.finish("nonogram"),
    }),
  );
}

function mountSpider(seed = 1, saved?: SpiderSave) {
  enter("spider", seed);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(SpiderGame, {
      seed,
      saved,
      onSave: (s) => checkpoint("spider", s as unknown as Record<string, unknown>),
      onDone: () => saves.finish("spider"),
    }),
  );
}

function mountNumMatch(seed = 1, saved?: NumMatchSave) {
  enter("nummatch", seed);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(NumMatchGame, {
      seed,
      saved,
      onSave: (s) => checkpoint("nummatch", s as unknown as Record<string, unknown>),
      onDone: () => saves.finish("nummatch"),
    }),
  );
}

function mountFlow(seed = 1, saved?: FlowSave) {
  enter("flow", seed);
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(FlowGame, {
      seed,
      saved,
      onSave: (s) => {
        if (Object.keys(s.paths).length > 0) {
          checkpoint("flow", s as unknown as Record<string, unknown>);
        } else {
          saves.remove("flow");
        }
      },
      onDone: () => saves.finish("flow"),
    }),
  );
}

function mountConnect4(
  mode: "solo" | "local" | "mail",
  props: { fragment?: string; saved?: Connect4Save } = {},
) {
  enter("connect4");
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(Connect4Game, {
      mode,
      fragment: props.fragment,
      saved: props.saved,
      onSave: (s) => {
        if (s.log) checkpoint("connect4", s as unknown as Record<string, unknown>);
        else saves.remove("connect4");
      },
      onDone: () => saves.finish("connect4"),
    }),
  );
}

function mountChess(
  mode: "solo" | "local" | "mail",
  props: { fragment?: string; saved?: ChessSave } = {},
) {
  enter("chess");
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(ChessGame, {
      mode,
      fragment: props.fragment,
      saved: props.saved,
      onSave: (s) => {
        if (s.moves.length > 0) {
          checkpoint("chess", s as unknown as Record<string, unknown>);
        } else {
          saves.remove("chess");
        }
      },
      onDone: () => saves.finish("chess"),
    }),
  );
}

function mountCornerstone(
  mode: "solo" | "local" | "mail",
  props: { seats?: number; fragment?: string; saved?: CornerstoneSave } = {},
) {
  enter("cornerstone");
  show("<div class=play><div id=panel></div></div>");
  const r = createRoot($("panel"));
  setRoot(r);
  r.render(
    createElement(CornerstoneGame, {
      mode,
      seats: props.seats,
      fragment: props.fragment,
      saved: props.saved,
      onSave: (s) => {
        if (s.moves.length > 0) {
          checkpoint("cornerstone", s as unknown as Record<string, unknown>);
        } else {
          saves.remove("cornerstone");
        }
      },
      onDone: () => saves.finish("cornerstone"),
    }),
  );
}

function table(
  id: string,
  log: string,
  key: string | null,
  seats = 2,
  hand?: { dice: number[]; held: boolean[]; rolls: number },
  vsAi = false,
) {
  enter(id);
  registerGameMenu({
    onNewGame: () =>
      key
        ? table(id, "", pack(random(32)), seats)
        : table(id, "", null, seats, undefined, vsAi),
  });
  const token = bumpEpoch();
  panel(id, key ? "By message · encrypted" : vsAi ? "Solo · vs Bot" : "Pass & play");
  const r = createRoot($("panel"));
  setRoot(r);
  if (key) {
    $("extra").innerHTML =
      `<label for=key>Game key</label><input readonly id=key><p>Save and send this key once in a separate trusted channel. Open only the latest turn. Play with friends: rolls are not verified.</p>`;
    $<HTMLInputElement>("key").value = key;
    keyButton();
    $("key").onclick = () => $<HTMLInputElement>("key").select();
  }
  const draw = (history: string, play?: (nextLog: string) => void) => {
    const Comp = rules[id] ? RuleTable : Table;
    r.render(
      createElement(Comp as typeof Table, {
        key: history,
        kind: id as "race" | "dice",
        log: history,
        hand: history === log ? hand : undefined,
        onHand: !key
          ? (h) =>
              checkpoint(id, {
                log: history,
                seats,
                ...(vsAi ? { vsAi: true } : {}),
                hand: h,
              })
          : undefined,
        seats,
        local: !key,
        vsAi,
        mode: vsAi ? "solo" : "local",
        play,
      }),
    );
  };
  const next = (history: string) => {
    if (!key) {
      if (match(id, history, seats).done) {
        saves.finish(id);
        rematch(() => table(id, "", null, seats, undefined, vsAi));
      } else {
        checkpoint(id, {
          log: history,
          seats,
          ...(vsAi ? { vsAi: true } : {}),
        });
      }
      return draw(history, next);
    }
    draw(history);
    const iv = random(12);
    crypt(
      "encrypt",
      key,
      iv,
      enc.encode(id + (seats === 2 ? "" : seats) + ":" + history),
      "g1",
    )
      .then((data) => {
        if (token === epoch) {
          output(
            link("g1." + pack([...iv, ...data])),
            match(id, history, seats).done
              ? "Share final result"
              : `Send to player ${1 + (match(id, history, seats).turn % seats)}`,
          );
        }
      })
      .catch(() => {
        if (token === epoch) {
          fail("Encryption unavailable. Use HTTPS.");
          draw(log, next);
        }
      });
  };
  draw(log, next);
}

function tableV2(id: string, fragment?: string, passphraseOverride?: string) {
  enter(id);
  registerGameMenu({
    onNewGame: () => tableV2(id),
  });
  const token = bumpEpoch();
  panel(id, "By message · encrypted");
  const r = createRoot($("panel"));
  setRoot(r);
  if (detectInAppBrowser()) {
    $("extra").innerHTML =
      `<div class="salvo-banner" role="alert">In-app browser detected. Open this link in Safari or Chrome so your match keys stay saved.</div>`;
  } else {
    $("extra").innerHTML =
      `<p>No manual key sharing needed. Send each new link back and forth in chat. Play with friends: rolls are not verified.</p>`;
  }

  const draw = (
    history: string,
    play?: (nextLog: string) => void,
  ) => {
    const Comp = rules[id] ? RuleTable : Table;
    r.render(
      createElement(Comp as typeof Table, {
        key: history,
        kind: id as "race" | "dice",
        log: history,
        seats: 2,
        local: false,
        play,
      }),
    );
  };

  if (!fragment) {
    $("send").innerHTML =
      `<p class="mail-hint">By message: play your first turn below to generate an encrypted invite link to send.</p>`;
    draw("", async (history) => {
      draw(history);
      try {
        const created = await createMatch(id, { log: history, seats: 2 }, {});
        if (token === epoch) {
          output(
            link(created.fragment),
            match(id, history, 2).done
              ? "Share final result"
              : "Send this v2 turn link",
          );
        }
      } catch (err) {
        if (token === epoch) {
          fail(
            err instanceof Error && err.message
              ? `Could not encrypt move: ${err.message}`
              : "Encryption unavailable. Use HTTPS.",
          );
        }
      }
    });
    return;
  }

  openEnvelope<{ log: string; seats: number }>(fragment, passphraseOverride)
    .then((opened) => {
      if (token !== epoch) return;
      const log = opened.publicState.log;
      const state = match(id, log, 2);
      if (state.done) {
        draw(log);
        return;
      }
      $("send").innerHTML =
        `<p class="mail-hint">By message: play your turn below to generate the encrypted reply link.</p>`;
      draw(log, async (history) => {
        draw(history);
        try {
          const { fragment: nextFrag } = await advanceEnvelope(
            opened.gameId,
            { log: history, seats: 2 },
            {},
          );
          if (token === epoch) {
            output(
              link(nextFrag),
              match(id, history, 2).done
                ? "Share final result"
                : "Send this turn link",
            );
          }
        } catch (err) {
          if (token === epoch) {
            fail(
              err instanceof Error && err.message
                ? `Could not encrypt move: ${err.message}`
                : "Could not encrypt move. Check browser storage.",
            );
          }
        }
      });
    })
    .catch((err) => {
      if (token !== epoch) return;
      if (err instanceof PassphraseRequiredError) {
        $("send").innerHTML =
          `<form id="passUnlockForm" class="turn-card group-list" style="margin-top:8px"><label class="turn-field" for="passUnlockInput"><span>Sync passphrase required</span><input id="passUnlockInput" type="password" placeholder="Enter sync passphrase" autocomplete="off"></label><div class="turn-actions"><button type="submit">Unlock match</button></div></form>`;
        fail(err.message);
        $<HTMLFormElement>("passUnlockForm").onsubmit = (e) => {
          e.preventDefault();
          const pass = $<HTMLInputElement>("passUnlockInput").value;
          tableV2(id, fragment, pass);
        };
        return;
      }
      fail(
        err instanceof Error
          ? err.message
          : "Cannot open this turn. Check the link and browser.",
      );
    });
}

function home() {
  const wasInGame = document.body.classList.contains("in-game");
  clear();
  clearCastGame();
  closeAllSheets();
  try {
    if (gameAt(location.pathname)) history.pushState(null, "", "/");
    else history.replaceState(null, "", location.href.split("#")[0]);
  } catch {
    // ignore history errors
  }
  if (!wasInGame && activeTab !== "library") {
    activeTab = "library";
  }
  shelf();
}
$("home").onclick = home;
const desktopHome = document.getElementById("desktopHome");
if (desktopHome) {
  desktopHome.innerHTML = `${OGS_LOCKUP_SVG}${OGS_COMPACT_LOCKUP_SVG}`;
  desktopHome.onclick = home;
}

const liveDeps = {
  catalog,
  enter,
  panel,
  duel,
  salvo,
  fallbackMail: (id: string, seats = 2) => {
    if (id === "triplet") return mailV2(undefined, enter);
    if (id === "duel") return duel("mail", { fragment: "" });
    if (id === "salvo") return salvo("mail");
    if (id === "connect4") return mountConnect4("mail");
    if (id === "chess") return mountChess("mail");
    if (id === "cornerstone") return mountCornerstone("mail", { seats: 2 });
    if (seats === 2) return tableV2(id);
    return table(id, "", pack(random(32)), seats);
  },
  onCancel: home,
};

const shellCallbacks: ShellCallbacks = {
  switchTab(tab) {
    activeTab = tab;
    shelf();
  },
  openCarJam(opts) {
    clear();
    openCarJam(opts);
  },
  launchGame(gameId, mode, seats = 2) {
    clear();
    if (gameId === "car") {
      openCarJam({ mode: "single" });
      return;
    }
    if (gameId === "solo") return solo(1, undefined, enter);
    if (mode === "live") {
      return liveRoom(gameId, { mode: "trystero", seats }, liveDeps);
    }
    if (mode === "ble") {
      return bleRoom(gameId, seats, liveDeps);
    }
    if (gameId === "triplet") {
      if (mode === "mail") return mailV2(undefined, enter);
      return localTriplet("", enter, { vsAi: mode === "solo" });
    }
    if (gameId === "duel") {
      if (mode === "mail") return duel("mail", { fragment: "" });
      return duel(mode === "solo" ? "solo" : "local");
    }
    if (gameId === "salvo") {
      return salvo(mode === "mail" ? "mail" : mode === "solo" ? "solo" : "local");
    }
    if (gameId === "orbit") return expansion("orbit", 1, "solo");
    if (gameId === "veil") {
      return expansion("veil", 1, mode === "solo" ? "solo" : "local");
    }
    if (gameId === "sudoku") return mountSudoku(random(1)[0] + 1);
    if (gameId === "nonogram") return mountNonogram(random(1)[0] + 1);
    if (gameId === "spider") return mountSpider(random(1)[0] + 1);
    if (gameId === "nummatch") return mountNumMatch(random(1)[0] + 1);
    if (gameId === "flow") return mountFlow(random(1)[0] + 1);
    if (gameId === "connect4") {
      return mountConnect4(
        mode === "mail" ? "mail" : mode === "solo" ? "solo" : "local",
      );
    }
    if (gameId === "chess") {
      return mountChess(
        mode === "mail" ? "mail" : mode === "solo" ? "solo" : "local",
      );
    }
    if (gameId === "cornerstone") {
      return mountCornerstone(
        mode === "mail" ? "mail" : mode === "solo" ? "solo" : "local",
        { seats: mode === "mail" ? 2 : seats },
      );
    }
    if (gameId === "race" || gameId === "dice" || rules[gameId]) {
      if (mode === "mail") {
        if (seats === 2) return tableV2(gameId);
        return table(gameId, "", pack(random(32)), seats);
      }
      return table(gameId, "", null, seats, undefined, mode === "solo");
    }
    return challenge(gameId, random(1)[0] + 1, [], undefined, {
      catalog,
      panel,
      enter,
    });
  },
  resumeGame(id, data) {
    try {
      if (id === "solo") {
        solo(data.level as number, data as { moves: number; lights: string }, enter);
      } else if (id === "triplet") {
        localTriplet((data.log as string) || "", enter, {
          vsAi: Boolean(data.vsAi),
        });
      } else if (id === "duel") {
        duel(data.mode === "solo" ? "solo" : "local", {
          saved: data as unknown as DuelSaveData,
        });
      } else if (id === "salvo") {
        salvo(data.mode === "solo" ? "solo" : "local", {
          saved: data as unknown as SalvoSaveData,
        });
      } else if (id === "orbit") {
        expansion("orbit", (data.level as number) || 1, "solo", data as unknown as OrbitSaveData);
      } else if (id === "veil") {
        expansion(
          "veil",
          1,
          data.mode === "solo" ? "solo" : "local",
          data as unknown as VeilSaveData,
        );
      } else if (id === "sudoku") {
        mountSudoku((data.seed as number) || 1, data as unknown as SudokuSave);
      } else if (id === "nonogram") {
        mountNonogram((data.seed as number) || 1, data as unknown as NonogramSave);
      } else if (id === "spider") {
        mountSpider((data.seed as number) || 1, data as unknown as SpiderSave);
      } else if (id === "nummatch") {
        mountNumMatch((data.seed as number) || 1, data as unknown as NumMatchSave);
      } else if (id === "flow") {
        mountFlow((data.seed as number) || 1, data as unknown as FlowSave);
      } else if (id === "connect4") {
        const s = data as unknown as Connect4Save;
        mountConnect4(s.vsAi ? "solo" : "local", { saved: s });
      } else if (id === "chess") {
        const s = data as unknown as ChessSave;
        mountChess(s.vsAi ? "solo" : "local", { saved: s });
      } else if (id === "cornerstone") {
        const s = data as unknown as CornerstoneSave;
        mountCornerstone(s.vsAi ? "solo" : "local", {
          seats: s.seats,
          saved: s,
        });
      } else if (id === "race" || id === "dice" || rules[id]) {
        table(
          id,
          (data.log as string) || "",
          null,
          (data.seats as number) || 2,
          data.hand as { dice: number[]; held: boolean[]; rolls: number } | undefined,
          Boolean(data.vsAi),
        );
      } else {
        challenge(
          id,
          data.seed as number,
          (data.actions as (number | string)[]) || [],
          undefined,
          { catalog, panel, enter },
        );
      }
    } catch {
      saves.remove(id);
      home();
      fail("That save could not be restored. Other games are unchanged.");
    }
  },
  openDaily() {
    const d = daily();
    challenge(d.id, d.seed, [], d, { catalog, panel, enter });
  },
  openJoinFragment(fragment) {
    location.hash = fragment;
  },
  rerender(opts) {
    if (shelfRendered) shelf(opts);
  },
};

function shelf(opts?: { keepSheets?: boolean }) {
  const scrollY = opts?.keepSheets ? window.scrollY : 0;
  shelfRendered = true;
  document.title = "Open Game Shelf";
  $("paper").hidden = true;
  $("err").textContent = "";
  if (!opts?.keepSheets) closeAllSheets();
  syncTabChrome(false);
  show("");
  if (activeTab === "library") renderLibraryTab(view, shellCallbacks);
  else if (activeTab === "shelf") renderShelfTab(view, shellCallbacks);
  else renderYouTab(view, shellCallbacks);
  if (opts?.keepSheets && scrollY) window.scrollTo(0, scrollY);
}

for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) {
  btn.onclick = () => {
    const nextTab = (btn.dataset.tab as TabId) || "library";
    if (document.body.classList.contains("in-game") || gameAt(location.pathname)) {
      clear();
      try {
        history.pushState(null, "", "/");
      } catch {
        // ignore history errors
      }
    }
    activeTab = nextTab;
    shelf();
  };
}
$("sheetBackdrop").onclick = closeAllSheets;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAllSheets();
});

function unlock(f: string) {
  const generic = f.startsWith("g1.");
  const token = epoch;
  show(
    `<div class="play unlock-play"><small>Encrypted turn</small><h2>${generic ? "Open game" : "Triplet"}</h2><p>Ask your friend for the game key separately. Only open the latest turn.</p><div id=panel><div class=game-play-area><form id=passUnlockForm><label for=key>Game key</label><input id=key type=password autocomplete=off maxlength=43><button id=unlock type=button class=cta-primary>Open turn</button></form></div></div></div>`,
  );
  const form = document.getElementById("passUnlockForm");
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      $("unlock").click();
    };
  }
  $("unlock").onclick = async () => {
    try {
      const key = $<HTMLInputElement>("key").value.trim();
      if (key.length !== 43 || f.length > (generic ? 740 : 62)) throw Error();
      const bytes = unpack(f.slice(3));
      const log = decodeUtf8(
        await crypt(
          "decrypt",
          key,
          bytes.slice(0, 12),
          bytes.slice(12),
          generic ? "g1" : "t1",
        ),
      );
      if (generic) {
        const m = /^([a-z]{1,16})([34]?):([0-6]+)$/.exec(log);
        if (!m) throw Error();
        const seats = Number(m[2] || 2);
        match(m[1], m[3], seats);
        if (token === epoch) table(m[1], m[3], key, seats);
        return;
      }
      if (!log) throw Error();
      replay(log);
      if (token === epoch) mail(log, key, enter);
    } catch {
      if (token === epoch) {
        fail("Cannot open this turn. Check the key and link.");
      }
    }
  };
}

function route() {
  shelfRendered = false;
  clear();
  $("paper").hidden = true;
  const f = location.hash.slice(1);
  const id = gameAt(location.pathname);
  if (!f && id) {
    if (id === "car") {
      const params = new URLSearchParams(location.search);
      const initialMode =
        !params.get("code") && params.get("mode") === "print" ? "bulk" : "single";
      const initialCode = params.get("code") || undefined;
      return openCarJam({ mode: initialMode, code: initialCode });
    }
    if (id === "solo") return solo(1, undefined, enter);
    if (id === "triplet") return localTriplet("", enter);
    if (id === "duel") return duel("local");
    if (id === "salvo") return salvo("local");
    if (id === "orbit") return expansion("orbit", 1, "solo");
    if (id === "veil") return expansion("veil", 1, "local");
    if (id === "sudoku") return mountSudoku(random(1)[0] + 1);
    if (id === "nonogram") return mountNonogram(random(1)[0] + 1);
    if (id === "spider") return mountSpider(random(1)[0] + 1);
    if (id === "nummatch") return mountNumMatch(random(1)[0] + 1);
    if (id === "flow") return mountFlow(random(1)[0] + 1);
    if (id === "connect4") return mountConnect4("local");
    if (id === "chess") return mountChess("local");
    if (id === "cornerstone") return mountCornerstone("local", { seats: 2 });
    if (id === "race" || id === "dice" || rules[id]) return table(id, "", null);
    if (catalog[id]) {
      return challenge(id, random(1)[0] + 1, [], undefined, {
        catalog,
        panel,
        enter,
      });
    }
  }
  if (/^daily-20\d\d-\d\d-\d\d$/.test(f)) {
    const date = f.slice(6);
    const time = Date.parse(date);
    if (
      !Number.isFinite(time) ||
      daily(time).date !== date ||
      time > Date.now()
    ) {
      shelf();
      return fail("This daily is not available.");
    }
    const d = daily(time);
    return challenge(d.id, d.seed, [], d, { catalog, panel, enter });
  }
  if (f.startsWith("live=")) {
    const parsed = parseLiveFragment(f);
    if (!parsed) {
      shelf();
      return fail("Invalid live room link. Ask for a new one.");
    }
    return liveRoom(
      id || "dice",
      { mode: "trystero", roomId: parsed.roomId, password: parsed.password },
      liveDeps,
    );
  }
  if (f.startsWith("join_") || f.startsWith("join.")) {
    try {
      const invite = parseInvite(f);
      return live(invite.id, invite.history, invite.code, {
        catalog,
        enter,
        panel,
        duel,
      });
    } catch {
      shelf();
      return fail("Invalid live invitation. Ask for a new one.");
    }
  }
  if (f.startsWith("e3_") || f.startsWith("e2.")) {
    try {
      const meta = peekEnvelopeMeta(f);
      if (meta.game === "salvo") return salvo("mail", { fragment: f });
      if (meta.game === "duel") return duel("mail", { fragment: f });
      if (meta.game === "triplet") return mailV2(f, enter);
      if (meta.game === "connect4") return mountConnect4("mail", { fragment: f });
      if (meta.game === "chess") return mountChess("mail", { fragment: f });
      if (meta.game === "cornerstone") {
        return mountCornerstone("mail", { seats: 2, fragment: f });
      }
      if (meta.game === "race" || meta.game === "dice" || rules[meta.game]) {
        return tableV2(meta.game, f);
      }
      shelf();
      return fail("Unsupported game link.");
    } catch {
      shelf();
      return fail("Invalid encrypted link. Ask for a new one.");
    }
  }
  if (f.startsWith("d1.")) duel("mail", { fragment: f });
  else if (f === "veil") expansion("veil", 1, "local");
  else if (/^orbit([1-4])?$/.test(f)) expansion("orbit", +(f.slice(5) || 1), "solo");
  else if (/^solo[1-6]$/.test(f)) solo(+f.at(-1)!, undefined, enter);
  else if (/^[tg]1\./.test(f)) unlock(f);
  else if (
    /^(trail|sonar|digits|words|draft|sudoku|nonogram|spider|nummatch|flow)-[1-9]\d{0,2}$/.test(f) &&
    +f.split("-")[1] <= 256
  ) {
    const [targetId, seedStr] = f.split("-");
    const seedNum = +seedStr;
    if (targetId === "sudoku") return mountSudoku(seedNum);
    if (targetId === "nonogram") return mountNonogram(seedNum);
    if (targetId === "spider") return mountSpider(seedNum);
    if (targetId === "nummatch") return mountNumMatch(seedNum);
    if (targetId === "flow") return mountFlow(seedNum);
    challenge(targetId, seedNum, [], undefined, {
      catalog,
      panel,
      enter,
    });
  } else shelf();
}

window.onpopstate = route;
syncNativeCastAppId(readUserPrefs().castAppId || "");
initNativeLinks((url) => {
  try {
    history.replaceState(null, "", url.pathname + url.search + url.hash);
    route();
  } catch {
    // ignore invalid history transitions
  }
});
route();
