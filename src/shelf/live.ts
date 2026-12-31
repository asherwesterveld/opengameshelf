import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { Table } from "../App";
import { RuleTable } from "../RuleTable";
import { play as match, rules } from "../engine/play";
import { isNativePlatform, shareBase } from "../platform";
import { canShare, shareFile, shareTurn } from "../share";
import { renderQrSvg } from "../shell/qr";
import {
  formatLiveFragment,
  generateRoomCredentials,
  type LiveTransport,
  type TransportStatus,
} from "../transport/types";
import { createTrysteroTransport } from "../transport/trystero";
import {
  connectBleGuestTransport,
  createBleHostTransport,
  ensureBleReady,
  openBleSettings,
  openLocSettings,
  scanBleTables,
} from "../transport/ble";
import {
  $,
  clear,
  epoch,
  fail,
  setRoot,
  setTransport,
  show,
} from "./dom";
import { board, replay, triplet } from "./triplet";

type LiveMessage =
  | { type: "start"; seats: number; seatIndex: number; log: string }
  | { type: "move"; log: string };

export type LiveDeps = {
  catalog: Record<string, [string, string, string]>;
  enter: (id: string) => void;
  panel: (id: string, mode: string) => void;
  duel: (
    mode: "local" | "mail" | "live",
    props?: {
      host?: boolean;
      channel?: RTCDataChannel;
      transport?: LiveTransport;
      fragment?: string;
      onDone?: () => void;
    },
  ) => void;
  salvo: (
    mode: "local" | "mail" | "live",
    props?: {
      host?: boolean;
      transport?: LiveTransport;
      fragment?: string;
      onDone?: () => void;
    },
  ) => void;
  fallbackMail: (id: string, seats: number) => void;
  onCancel: () => void;
};

function isLiveMsg(data: unknown): data is LiveMessage {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  if (obj.type === "start") {
    return (
      typeof obj.seats === "number" &&
      typeof obj.seatIndex === "number" &&
      typeof obj.log === "string"
    );
  }
  if (obj.type === "move") {
    return typeof obj.log === "string";
  }
  return false;
}

export function liveRoom(
  id: string,
  opts: {
    mode: "trystero";
    roomId?: string;
    password?: string;
    seats?: number;
  },
  deps: LiveDeps,
) {
  deps.enter(id);
  clear();
  const token = epoch;
  const classic = id === "triplet";
  const isDuel = id === "duel";
  const isSalvo = id === "salvo";
  const multi = id === "race" || id === "dice";
  const maxSeats = multi ? Math.min(4, Math.max(2, opts.seats ?? 2)) : 2;
  const step = id === "dice" ? 6 : 1;
  const title = classic
    ? "Triplet"
    : isDuel
      ? "Tide Vault"
      : isSalvo
        ? "Salvo Fleet"
        : deps.catalog[id]?.[0] || id;
  const isHost = !opts.roomId;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const btHint = isNativePlatform()
      ? "Offline — use Pass & play or Bluetooth instead."
      : "Offline — use Pass & play instead.";
    show(
      `<div class="play"><div class="live-lobby"><h3>${title}</h3><p>${btHint}</p><button type="button" id="liveBack" class="alt">Back</button></div></div>`,
    );
    $("liveBack").onclick = deps.onCancel;
    return;
  }

  const creds = isHost
    ? generateRoomCredentials()
    : { roomId: opts.roomId!, password: opts.password! };
  const inviteUrl = `${shareBase()}#${formatLiveFragment(creds.roomId, creds.password)}`;

  const escapeHtml = (s: string) =>
    s.replace(/[&<>"']/g, (ch) =>
      ch === "&"
        ? "&amp;"
        : ch === "<"
          ? "&lt;"
          : ch === ">"
            ? "&gt;"
            : ch === '"'
              ? "&quot;"
              : "&#39;",
    );

  const renderTimeout = (
    detail?: string,
    diag?: { reason: string; log: string },
  ) => {
    if (epoch !== token) return;
    const reason = diag?.reason || detail || "Direct connection timed out.";
    const report =
      diag?.log ||
      [
        "Open Game Shelf — Live Diagnostics",
        `Time: ${new Date().toISOString()}`,
        `Role: ${isHost ? "host" : "guest"} | Room: ${creds.roomId.slice(0, 4)}…`,
        `Reason: ${reason}`,
        `Online: ${typeof navigator === "undefined" ? "unknown" : navigator.onLine}`,
        typeof navigator !== "undefined" ? `UA: ${navigator.userAgent}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    const logFilename = `ogs-live-${creds.roomId.slice(0, 6)}.log`;
    show(
      `<div class="play"><div class="live-timeout-banner" role="alert"><h3>Couldn't connect directly</h3><p class="live-fail-reason">${escapeHtml(reason)}</p><p>Try turning off VPN or having one player switch between Wi-Fi and mobile data, or continue via By message instead.</p><details class="live-diag-details"><summary>Troubleshooting log</summary><pre class="live-diag-pre">${escapeHtml(report)}</pre></details><div class="live-actions"><button type="button" id="liveFallbackMail">Continue via By message</button><button type="button" id="liveRetry" class="alt">Retry</button><button type="button" id="liveShareLog" class="alt">Share log (.log)</button><button type="button" id="liveCopyLog" class="alt">Copy log</button><button type="button" id="liveCancelTimeout" class="alt">Cancel</button></div></div></div>`,
    );
    $("liveFallbackMail").onclick = () => {
      clear();
      deps.fallbackMail(id, maxSeats);
    };
    $("liveRetry").onclick = () => liveRoom(id, opts, deps);
    const shareLogBtn = document.getElementById("liveShareLog");
    if (shareLogBtn) {
      shareLogBtn.onclick = async () => {
        const result = await shareFile(
          "Open Game Shelf · Live Log",
          logFilename,
          report,
        );
        if (result === "downloaded") {
          shareLogBtn.textContent = "Downloaded .log";
        } else if (result === "failed") {
          shareLogBtn.textContent = "Share failed";
        }
      };
    }
    $("liveCopyLog").onclick = async () => {
      try {
        await navigator.clipboard.writeText(report);
        $("liveCopyLog").textContent = "Log copied";
      } catch {
        const pre = document.querySelector(".live-diag-pre");
        const details = document.querySelector(".live-diag-details");
        if (details instanceof HTMLDetailsElement) details.open = true;
        if (pre) {
          const range = document.createRange();
          range.selectNodeContents(pre);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
        $("liveCopyLog").textContent = "Select & copy log above";
      }
    };
    $("liveCancelTimeout").onclick = () => {
      clear();
      deps.onCancel();
    };
  };

  if (isHost) {
    const hasShare = canShare();
    show(
      `<div class="play"><div class="live-lobby"><small>Live · Peer-to-peer</small><h3>${title}</h3><p id="liveStatusText" class="live-status-text">Waiting for friend…</p><div id="liveCount" class="live-count">1 / ${maxSeats} joined</div><div id="liveQrBox" class="live-qr-box" aria-label="Invite QR code"></div><div class="live-actions">${hasShare ? '<button type="button" id="liveShareBtn">Share Invite Link</button><button type="button" id="liveCopyBtn" class="alt">Copy Link</button>' : '<button type="button" id="liveCopyBtn">Copy Link</button>'}${multi ? '<button type="button" id="liveStartBtn" class="alt" hidden>Start Game</button>' : ""}<button type="button" id="liveCancelBtn" class="alt">Cancel</button></div><p class="live-privacy-note">Direct peer-to-peer. Your IP address is visible to the other player.</p></div></div>`,
    );
    void renderQrSvg(inviteUrl)
      .then((svg) => {
        const box = document.getElementById("liveQrBox");
        if (box && epoch === token) box.innerHTML = svg;
      })
      .catch(() => {});
    const shareBtn = document.getElementById("liveShareBtn");
    if (shareBtn) {
      shareBtn.onclick = () => {
        void shareTurn(`${title} · Open Game Shelf`, "", inviteUrl);
      };
    }
    $("liveCopyBtn").onclick = async () => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        $("liveCopyBtn").textContent = "Link copied";
      } catch {
        fail("Could not copy link. Share it manually: " + inviteUrl);
      }
    };
    $("liveCancelBtn").onclick = () => {
      clear();
      deps.onCancel();
    };
  } else {
    show(
      `<div class="play"><div class="live-lobby"><small>Live · Peer-to-peer</small><h3>${title}</h3><div class="live-spinner" aria-hidden="true"></div><p id="liveStatusText" class="live-status-text">Connecting to room…</p><div class="live-actions"><button type="button" id="liveCancelBtn" class="alt">Cancel</button></div><p class="live-privacy-note">Direct peer-to-peer. Your IP address is visible to the other player.</p></div></div>`,
    );
    $("liveCancelBtn").onclick = () => {
      clear();
      deps.onCancel();
    };
  }

  void createTrysteroTransport({
    roomId: creds.roomId,
    password: creds.password,
    isHost,
  })
    .then((t) => {
      if (epoch !== token) {
        void t.leave();
        return;
      }
      setTransport(t);

      let started = false;
      let log = "";
      let seats = maxSeats;
      let mySeat = isHost ? 0 : 1;
      const joinedPeers: string[] = [];
      let activeRoot: ReturnType<typeof createRoot> | null = null;
      let reconnecting = false;

      const updateStatusStrip = () => {
        const badge = document.getElementById("liveReconnBadge");
        if (badge) badge.hidden = !reconnecting;
      };

      const startMatch = () => {
        if (started || epoch !== token) return;
        started = true;
        if (isDuel) {
          deps.duel("live", { host: isHost, transport: t });
          return;
        }
        if (isSalvo) {
          deps.salvo("live", { host: isHost, transport: t });
          return;
        }
        if (isHost) {
          seats = multi ? Math.max(2, 1 + joinedPeers.length) : 2;
          joinedPeers.slice(0, seats - 1).forEach((peerId, idx) => {
            void t.send(
              { type: "start", seats, seatIndex: idx + 1, log: "" } satisfies LiveMessage,
              peerId,
            );
          });
        }
        if (classic) {
          triplet("Live · connected", deps.enter);
        } else {
          deps.panel(id, "Live · connected");
          activeRoot = createRoot($("panel"));
          setRoot(activeRoot);
        }
        const sendEl = document.getElementById("send");
        if (sendEl) {
          sendEl.innerHTML = `<div id="liveReconnBadge" class="live-reconnecting" hidden>Reconnecting…</div>`;
        }
        draw();
      };

      const myTurn = () => (log.length / step) % seats === mySeat;

      const validate = (next: string): boolean => {
        if (next.length !== log.length + step || !next.startsWith(log)) {
          return false;
        }
        if (classic) replay(next);
        else match(id, next, seats);
        return true;
      };

      const sendMove = (next: string) => {
        if (!myTurn() || !validate(next)) return;
        log = next;
        draw();
        void t.send({ type: "move", log: next } satisfies LiveMessage);
      };

      const draw = () => {
        if (classic) {
          board(log, myTurn(), sendMove);
        } else {
          const Comp = rules[id] ? RuleTable : Table;
          activeRoot?.render(
            createElement(Comp as typeof Table, {
              key: `${seats}:${log}`,
              kind: id as "race" | "dice",
              log,
              seats,
              play: myTurn() ? sendMove : undefined,
            }),
          );
        }
        updateStatusStrip();
      };

      if (isHost && multi) {
        const startBtn = document.getElementById("liveStartBtn");
        if (startBtn) startBtn.onclick = startMatch;
      }

      t.onStatusChange((status: TransportStatus, detail?: string) => {
        if (epoch !== token) return;
        if (status === "timeout" && !started) {
          renderTimeout(detail, t.getDiagnostics?.());
          return;
        }
        if (status === "reconnecting" && started) {
          reconnecting = true;
          updateStatusStrip();
        } else if (status === "connected" && started) {
          reconnecting = false;
          updateStatusStrip();
        }
      });

      t.onPeerJoin((peerId) => {
        if (epoch !== token) return;
        reconnecting = false;
        updateStatusStrip();
        if (!joinedPeers.includes(peerId)) {
          joinedPeers.push(peerId);
        }
        if (isHost && !started) {
          const countEl = document.getElementById("liveCount");
          if (countEl) {
            countEl.textContent = `${1 + joinedPeers.length} / ${maxSeats} joined`;
          }
          const startBtn = document.getElementById("liveStartBtn");
          if (multi && startBtn) {
            startBtn.hidden = false;
          }
          if (1 + joinedPeers.length >= maxSeats || (!multi && joinedPeers.length >= 1)) {
            startMatch();
          }
        }
      });

      t.onPeerLeave((peerId) => {
        if (epoch !== token) return;
        const idx = joinedPeers.indexOf(peerId);
        if (idx >= 0) joinedPeers.splice(idx, 1);
        if (started) {
          reconnecting = true;
          updateStatusStrip();
        } else if (isHost) {
          const countEl = document.getElementById("liveCount");
          if (countEl) {
            countEl.textContent = `${1 + joinedPeers.length} / ${maxSeats} joined`;
          }
        }
      });

      if (!isDuel && !isSalvo) {
        t.onMessage((payload) => {
          if (epoch !== token || !isLiveMsg(payload)) return;
          if (payload.type === "start" && !isHost && !started) {
            seats = payload.seats;
            mySeat = payload.seatIndex;
            log = payload.log;
            startMatch();
            return;
          }
          if (payload.type === "move" && started && validate(payload.log)) {
            log = payload.log;
            draw();
            if (isHost && seats > 2) {
              void t.send({ type: "move", log } satisfies LiveMessage);
            }
          }
        });
      } else if (!isHost) {
        t.onPeerJoin(() => {
          if (!started && epoch === token) {
            startMatch();
          }
        });
      }
    })
    .catch((err: unknown) => {
      if (epoch !== token) return;
      const e = err instanceof Error ? err : new Error(String(err));
      const reason = `${e.name}: ${e.message}`;
      const log = [
        "Open Game Shelf — Live Diagnostics",
        `Time: ${new Date().toISOString()}`,
        `Role: ${isHost ? "host" : "guest"} | Room: ${creds.roomId.slice(0, 4)}…`,
        `Reason: ${reason}`,
        `Online: ${typeof navigator === "undefined" ? "unknown" : navigator.onLine}`,
        typeof navigator !== "undefined" ? `UA: ${navigator.userAgent}` : "",
        e.stack ? `\nStack:\n${e.stack}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      renderTimeout(reason, { reason, log });
    });
}

export function bleRoom(id: string, seatsRequested: number, deps: LiveDeps) {
  deps.enter(id);
  clear();
  const token = epoch;
  const classic = id === "triplet";
  const isDuel = id === "duel";
  const isSalvo = id === "salvo";
  const multi = id === "race" || id === "dice";
  const maxSeats = multi ? Math.min(4, Math.max(2, seatsRequested || 2)) : 2;
  const step = id === "dice" ? 6 : 1;
  const title = classic
    ? "Triplet"
    : isDuel
      ? "Tide Vault"
      : isSalvo
        ? "Salvo Fleet"
        : deps.catalog[id]?.[0] || id;
  let stopScan: (() => Promise<void>) | null = null;

  const cleanupScan = () => {
    if (stopScan) {
      const fn = stopScan;
      stopScan = null;
      void fn();
    }
  };

  const attachGame = (t: LiveTransport, isHost: boolean) => {
    setTransport(t);
    let started = false;
    let log = "";
    let seats = maxSeats;
    let mySeat = isHost ? 0 : 1;
    const joinedPeers: string[] = [];
    let activeRoot: ReturnType<typeof createRoot> | null = null;
    let reconnecting = false;

    const updateStatusStrip = () => {
      const badge = document.getElementById("liveReconnBadge");
      if (badge) badge.hidden = !reconnecting;
    };

    const startMatch = () => {
      if (started || epoch !== token) return;
      started = true;
      if (isDuel) {
        deps.duel("live", { host: isHost, transport: t });
        return;
      }
      if (isSalvo) {
        deps.salvo("live", { host: isHost, transport: t });
        return;
      }
      if (isHost) {
        seats = multi ? Math.max(2, 1 + joinedPeers.length) : 2;
        joinedPeers.slice(0, seats - 1).forEach((peerId, idx) => {
          void t.send(
            { type: "start", seats, seatIndex: idx + 1, log: "" } satisfies LiveMessage,
            peerId,
          );
        });
      }
      if (classic) {
        triplet("Bluetooth · connected", deps.enter);
      } else {
        deps.panel(id, "Bluetooth · connected");
        activeRoot = createRoot($("panel"));
        setRoot(activeRoot);
      }
      const sendEl = document.getElementById("send");
      if (sendEl) {
        sendEl.innerHTML = `<div id="liveReconnBadge" class="live-reconnecting" hidden>Reconnecting…</div>`;
      }
      draw();
    };

    const myTurn = () => (log.length / step) % seats === mySeat;
    const validate = (next: string): boolean => {
      if (next.length !== log.length + step || !next.startsWith(log)) {
        return false;
      }
      if (classic) replay(next);
      else match(id, next, seats);
      return true;
    };
    const sendMove = (next: string) => {
      if (!myTurn() || !validate(next)) return;
      log = next;
      draw();
      void t.send({ type: "move", log: next } satisfies LiveMessage);
    };
    const draw = () => {
      if (classic) board(log, myTurn(), sendMove);
      else {
        const Comp = rules[id] ? RuleTable : Table;
        activeRoot?.render(
          createElement(Comp as typeof Table, {
            key: `${seats}:${log}`,
            kind: id as "race" | "dice",
            log,
            seats,
            play: myTurn() ? sendMove : undefined,
          }),
        );
      }
      updateStatusStrip();
    };

    if (isHost && multi) {
      const startBtn = document.getElementById("bleStartBtn");
      if (startBtn) startBtn.onclick = startMatch;
    }

    t.onPeerJoin((peerId) => {
      if (epoch !== token) return;
      reconnecting = false;
      updateStatusStrip();
      if (!joinedPeers.includes(peerId)) joinedPeers.push(peerId);
      if (isHost && !started) {
        const countEl = document.getElementById("bleCount");
        if (countEl) countEl.textContent = `${1 + joinedPeers.length} / ${maxSeats}`;
        const startBtn = document.getElementById("bleStartBtn");
        if (multi && startBtn) startBtn.hidden = false;
        if (1 + joinedPeers.length >= maxSeats || (!multi && joinedPeers.length >= 1)) {
          startMatch();
        }
      }
    });

    t.onPeerLeave((peerId) => {
      if (epoch !== token) return;
      const idx = joinedPeers.indexOf(peerId);
      if (idx >= 0) joinedPeers.splice(idx, 1);
      if (started) {
        reconnecting = true;
        updateStatusStrip();
      } else if (isHost) {
        const countEl = document.getElementById("bleCount");
        if (countEl) countEl.textContent = `${1 + joinedPeers.length} / ${maxSeats}`;
      }
    });

    if (!isDuel && !isSalvo) {
      t.onMessage((payload) => {
        if (epoch !== token || !isLiveMsg(payload)) return;
        if (payload.type === "start" && !isHost && !started) {
          seats = payload.seats;
          mySeat = payload.seatIndex;
          log = payload.log;
          startMatch();
          return;
        }
        if (payload.type === "move" && started && validate(payload.log)) {
          log = payload.log;
          draw();
          if (isHost && seats > 2) {
            void t.send({ type: "move", log } satisfies LiveMessage);
          }
        }
      });
    } else if (!isHost) {
      t.onPeerJoin(() => {
        if (!started && epoch === token) startMatch();
      });
    }
  };

  const showBleError = (
    message: string,
    reason?: "bluetooth-off" | "location-off" | "unavailable" | "permission-denied",
    canOpenSettings = false,
  ) => {
    show(
      `<div class="play"><div class="live-lobby"><small>Bluetooth · Offline</small><h3>${title}</h3><p>${message}</p><div class="live-actions">${canOpenSettings ? '<button type="button" id="bleSettingsBtn">Open Settings</button>' : ""}<button type="button" id="bleRetryBtn" class="alt">Try again</button><button type="button" id="bleBackBtn" class="alt">Cancel</button></div></div></div>`,
    );
    const settingsBtn = document.getElementById("bleSettingsBtn");
    if (settingsBtn) {
      settingsBtn.onclick = () => {
        if (reason === "location-off") void openLocSettings();
        else void openBleSettings();
      };
    }
    $("bleRetryBtn").onclick = () => bleRoom(id, maxSeats, deps);
    $("bleBackBtn").onclick = () => {
      cleanupScan();
      clear();
      deps.onCancel();
    };
  };

  show(
    `<div class="play"><div class="live-lobby"><small>Bluetooth · Offline</small><h3>${title}</h3><p class="live-status-text">Host a nearby table or join one without internet.</p><div class="live-actions"><button type="button" id="bleHostBtn">Host a table</button><button type="button" id="bleJoinBtn" class="alt">Join a table</button><button type="button" id="bleCancelBtn" class="alt">Cancel</button></div><p class="live-privacy-note">Keep both phones awake and the app open while playing.</p></div></div>`,
  );

  $("bleCancelBtn").onclick = () => {
    cleanupScan();
    clear();
    deps.onCancel();
  };

  $("bleHostBtn").onclick = async () => {
    const ready = await ensureBleReady("peripheral");
    if (epoch !== token) return;
    if (!ready.ok) return showBleError(ready.message, ready.reason, ready.canOpenSettings);
    const tableCode = String(Math.floor(10 + Math.random() * 90));
    show(
      `<div class="play"><div class="live-lobby"><small>Bluetooth · Hosting</small><h3>Hosting Table ${tableCode}</h3><p class="live-status-text">Nearby players can join</p><div id="bleCount" class="live-count">1 / ${maxSeats}</div><div class="live-actions">${multi ? '<button type="button" id="bleStartBtn" hidden>Start Game</button>' : ""}<button type="button" id="bleCancelBtn" class="alt">Cancel</button></div><p class="live-privacy-note">Keep both phones awake and the app open while playing.</p></div></div>`,
    );
    $("bleCancelBtn").onclick = () => {
      clear();
      deps.onCancel();
    };
    try {
      const hostTransport = await createBleHostTransport({
        gameName: title,
        tableCode,
      });
      if (epoch !== token) {
        void hostTransport.leave();
        return;
      }
      attachGame(hostTransport, true);
    } catch (err) {
      if (epoch === token) {
        showBleError(
          err instanceof Error
            ? `Could not start Bluetooth host: ${err.message}`
            : "Could not start Bluetooth host.",
        );
      }
    }
  };

  $("bleJoinBtn").onclick = async () => {
    const ready = await ensureBleReady("central");
    if (epoch !== token) return;
    if (!ready.ok) return showBleError(ready.message, ready.reason, ready.canOpenSettings);
    show(
      `<div class="play"><div class="live-lobby"><small>Bluetooth · Scanning</small><h3>Join a table</h3><div class="live-spinner" aria-hidden="true"></div><div id="bleTableList" class="live-actions"></div><button type="button" id="bleCancelBtn" class="alt">Cancel</button><p class="live-privacy-note">Keep both phones awake and the app open while playing.</p></div></div>`,
    );
    $("bleCancelBtn").onclick = () => {
      cleanupScan();
      clear();
      deps.onCancel();
    };
    try {
      stopScan = await scanBleTables((table) => {
        if (epoch !== token) return;
        const list = document.getElementById("bleTableList");
        if (!list) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = table.name;
        btn.onclick = async () => {
          cleanupScan();
          show(
            `<div class="play"><div class="live-lobby"><small>Bluetooth</small><h3>${table.name}</h3><div class="live-spinner" aria-hidden="true"></div><p class="live-status-text">Connecting…</p><button type="button" id="bleCancelBtn" class="alt">Cancel</button></div></div>`,
          );
          $("bleCancelBtn").onclick = () => {
            clear();
            deps.onCancel();
          };
          try {
            const guestTransport = await connectBleGuestTransport(table.deviceId);
            if (epoch !== token) {
              void guestTransport.leave();
              return;
            }
            attachGame(guestTransport, false);
          } catch (err) {
            if (epoch === token) {
              showBleError(
                err instanceof Error
                  ? `Could not connect: ${err.message}`
                  : "Could not connect to table.",
              );
            }
          }
        };
        list.append(btn);
      });
    } catch (err) {
      if (epoch === token) {
        showBleError(
          err instanceof Error
            ? `Bluetooth scan failed: ${err.message}`
            : "Could not scan for Bluetooth tables.",
        );
      }
    }
  };
}
