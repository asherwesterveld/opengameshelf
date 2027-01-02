import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameFrame } from "../../components/GameFrame";
import {
  PassphraseRequiredError,
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  openEnvelope,
} from "../../crypto/envelope";
import { shareBase } from "../../platform";
import { shareTurn } from "../../share";
import type { GameMenuConfig } from "../../shell/gameMenu";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import type { LiveTransport } from "../../transport/types";
import { publishCastSnapshot } from "../../cast/sender";
import {
  COLS,
  ROWS,
  applyLog,
  chooseBestColumn,
  dropRow,
  type Connect4Save,
} from "./engine";
import "./connect4.css";

export type Connect4GameProps = {
  mode: "solo" | "local" | "mail" | "live";
  transport?: LiveTransport;
  host?: boolean;
  fragment?: string;
  saved?: Connect4Save;
  onSave?: (s: Connect4Save) => void;
  onDone?: () => void;
};

type PublicConnect4 = {
  log: string;
};

type LiveConnect4Msg =
  | { type: "c4-ready" }
  | { type: "c4-start"; log: string; round: number }
  | { type: "c4-move"; log: string; round: number }
  | { type: "c4-rematch"; round: number };

const COL_LABELS = ["1", "2", "3", "4", "5", "6", "7"];

export default function Connect4Game({
  mode,
  transport,
  host = false,
  fragment,
  saved,
  onSave,
  onDone,
}: Connect4GameProps) {
  const isSolo = mode === "solo";
  const isLocal = mode === "local";
  const isMail = mode === "mail";
  const isLive = mode === "live";
  const inApp = isMail && detectInAppBrowser();

  const [log, setLog] = useState<string>(() =>
    saved && (isSolo || isLocal) ? saved.log : "",
  );
  const [aiThinking, setAiThinking] = useState(false);

  // Live state
  const [peerReady, setPeerReady] = useState(false);
  const [liveRound, setLiveRound] = useState(0);

  // Mail state
  const [gameId, setGameId] = useState("");
  const [mailSeat, setMailSeat] = useState<0 | 1>(0);
  const [out, setOut] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsSyncPass, setNeedsSyncPass] = useState(false);
  const [syncPassInput, setSyncPassInput] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(
    undefined,
  );

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const state = useMemo(() => {
    try {
      return applyLog(log);
    } catch {
      return applyLog("");
    }
  }, [log]);

  const doneNotifiedRef = useRef(state.done);
  const logRef = useRef(log);
  logRef.current = log;
  const liveRoundRef = useRef(liveRound);
  liveRoundRef.current = liveRound;
  const peerReadyRef = useRef(false);
  const guestAckedRef = useRef(false);

  const notifyDoneOnce = useCallback(() => {
    if (!doneNotifiedRef.current) {
      doneNotifiedRef.current = true;
      playWin();
      onDoneRef.current?.();
    }
  }, []);

  // Open incoming mail envelope
  useEffect(() => {
    if (!isMail || !fragment) return;
    let cancelled = false;
    setBusy(true);
    setNeedsSyncPass(false);
    openEnvelope<PublicConnect4, Record<string, never>>(
      fragment,
      unlockAttempt,
    )
      .then((opened) => {
        if (cancelled) return;
        setError("");
        setGameId(opened.gameId);
        setMailSeat(opened.seat);
        const nextLog = opened.publicState?.log ?? "";
        const nextState = applyLog(nextLog);
        setLog(nextLog);
        setOut("");
        setShareNote("");
        if (nextState.done) {
          doneNotifiedRef.current = true;
          onDoneRef.current?.();
        } else {
          doneNotifiedRef.current = false;
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof PassphraseRequiredError) {
          setNeedsSyncPass(true);
        }
        setError(
          err instanceof Error
            ? err.message
            : "Could not open this Four in a Row link.",
        );
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isMail, fragment, unlockAttempt]);

  // Live transport ready/start handshake & move sync
  useEffect(() => {
    if (!isLive || !transport) return;
    peerReadyRef.current = false;
    guestAckedRef.current = false;

    const markPeerReady = () => {
      if (!peerReadyRef.current) {
        peerReadyRef.current = true;
        setPeerReady(true);
      }
    };

    const unsubMsg = transport.onMessage((payload) => {
      if (!payload || typeof payload !== "object") return;
      const msg = payload as LiveConnect4Msg;

      if (msg.type === "c4-ready") {
        const wasReady = peerReadyRef.current;
        markPeerReady();
        if (host && !wasReady) {
          void transport.send({
            type: "c4-start",
            log: logRef.current,
            round: liveRoundRef.current,
          } satisfies LiveConnect4Msg);
        }
        return;
      }

      if (msg.type === "c4-start") {
        markPeerReady();
        if (
          typeof msg.round === "number" &&
          msg.round >= liveRoundRef.current &&
          typeof msg.log === "string"
        ) {
          try {
            const parsed = applyLog(msg.log);
            setLiveRound(msg.round);
            setLog(msg.log);
            doneNotifiedRef.current = parsed.done;
          } catch {
            // ignore malformed sync
          }
        }
        if (!host && !guestAckedRef.current) {
          guestAckedRef.current = true;
          void transport.send({ type: "c4-ready" } satisfies LiveConnect4Msg);
        }
        return;
      }

      if (msg.type === "c4-move" && typeof msg.log === "string") {
        markPeerReady();
        if (msg.round !== liveRoundRef.current) return;
        const cur = logRef.current;
        if (msg.log.length !== cur.length + 1 || !msg.log.startsWith(cur)) {
          return;
        }
        try {
          const parsed = applyLog(msg.log);
          setLog(msg.log);
          playTap();
          if (parsed.done) {
            notifyDoneOnce();
          }
        } catch {
          // ignore invalid remote move
        }
        return;
      }

      if (msg.type === "c4-rematch" && typeof msg.round === "number") {
        if (msg.round > liveRoundRef.current) {
          markPeerReady();
          setLiveRound(msg.round);
          setLog("");
          doneNotifiedRef.current = false;
        }
      }
    });

    const unsubJoin = transport.onPeerJoin(() => {
      if (host) {
        void transport.send({
          type: "c4-start",
          log: logRef.current,
          round: liveRoundRef.current,
        } satisfies LiveConnect4Msg);
      } else if (!peerReadyRef.current) {
        void transport.send({ type: "c4-ready" } satisfies LiveConnect4Msg);
      }
    });

    // Send initial handshake message after subscriptions are registered
    if (host) {
      void transport.send({
        type: "c4-start",
        log: logRef.current,
        round: liveRoundRef.current,
      } satisfies LiveConnect4Msg);
    } else {
      void transport.send({ type: "c4-ready" } satisfies LiveConnect4Msg);
    }

    return () => {
      unsubMsg();
      unsubJoin();
    };
  }, [isLive, transport, host, notifyDoneOnce]);

  // Solo AI turn
  useEffect(() => {
    if (!isSolo || state.done || state.turn !== 2) {
      setAiThinking(false);
      return;
    }
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const col = chooseBestColumn(logRef.current);
      if (col >= 0) {
        const nextLog = logRef.current + String(col);
        const nextState = applyLog(nextLog);
        setLog(nextLog);
        playTap();
        if (nextState.done) {
          notifyDoneOnce();
        } else {
          onSaveRef.current?.({ log: nextLog, vsAi: true });
        }
      }
      setAiThinking(false);
    }, 240);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isSolo, state.done, state.turn, log, notifyDoneOnce]);

  const handleNewGame = useCallback(() => {
    playTap();
    hapticTap();
    setError("");
    setShareNote("");
    setOut("");
    setAiThinking(false);
    doneNotifiedRef.current = false;

    if (isLive && transport) {
      const nextRound = liveRoundRef.current + 1;
      setLiveRound(nextRound);
      setLog("");
      void transport.send({
        type: "c4-rematch",
        round: nextRound,
      } satisfies LiveConnect4Msg);
      return;
    }

    if (isMail) {
      setGameId("");
      setMailSeat(0);
      setLog("");
      if (fragment) {
        try {
          history.replaceState(null, "", location.pathname);
        } catch {
          // ignore history errors
        }
      }
      return;
    }

    setLog("");
    if (isSolo) {
      onSaveRef.current?.({ log: "", vsAi: true });
    } else if (isLocal) {
      onSaveRef.current?.({ log: "" });
    }
  }, [isLive, transport, isMail, fragment, isSolo, isLocal]);

  const handleUndo = useCallback(() => {
    if ((!isSolo && !isLocal) || aiThinking || log.length === 0) return;
    playTap();
    hapticTap();
    const trim = isSolo && state.turn === 1 && log.length >= 2 ? 2 : 1;
    const nextLog = log.slice(0, log.length - trim);
    doneNotifiedRef.current = false;
    setLog(nextLog);
    if (isSolo) {
      onSaveRef.current?.({ log: nextLog, vsAi: true });
    } else {
      onSaveRef.current?.({ log: nextLog });
    }
  }, [isSolo, isLocal, aiThinking, log, state.turn]);

  const myLivePlayer: 1 | 2 =
    liveRound % 2 === 0 ? (host ? 1 : 2) : host ? 2 : 1;
  const myMailPlayer: 1 | 2 = mailSeat === 0 ? 1 : 2;

  const canInteract = useMemo(() => {
    if (state.done || busy || aiThinking) return false;
    if (isSolo) return state.turn === 1;
    if (isLocal) return true;
    if (isLive) return peerReady && state.turn === myLivePlayer;
    if (isMail) {
      if (out) return false;
      if (!fragment && !gameId) return state.turn === 1;
      return !error && state.turn === myMailPlayer;
    }
    return false;
  }, [
    state.done,
    state.turn,
    busy,
    aiThinking,
    isSolo,
    isLocal,
    isLive,
    peerReady,
    myLivePlayer,
    isMail,
    out,
    fragment,
    gameId,
    error,
    myMailPlayer,
  ]);

  const handleDrop = useCallback(
    async (col: number) => {
      if (!canInteract) return;
      const landing = dropRow(state.board, col);
      if (landing < 0) return;

      playTap();
      hapticTap();

      const nextLog = log + String(col);
      const nextState = applyLog(nextLog);

      if (isMail) {
        setBusy(true);
        setError("");
        try {
          if (!gameId) {
            const created = await createMatch<
              PublicConnect4,
              Record<string, never>
            >("connect4", { log: nextLog }, {});
            setGameId(created.gameId);
            setMailSeat(0);
            setLog(nextLog);
            setOut(shareBase() + "#" + created.fragment);
            setShareNote("");
          } else {
            const { fragment: nextFrag } = await advanceEnvelope<
              PublicConnect4,
              Record<string, never>
            >(gameId, { log: nextLog }, {});
            setLog(nextLog);
            setOut(shareBase() + "#" + nextFrag);
            setShareNote("");
          }
          if (nextState.done) {
            notifyDoneOnce();
          }
        } catch {
          setError("Could not encrypt turn link. Check browser storage.");
        } finally {
          setBusy(false);
        }
        return;
      }

      setLog(nextLog);
      if (isLive && transport) {
        void transport.send({
          type: "c4-move",
          log: nextLog,
          round: liveRound,
        } satisfies LiveConnect4Msg);
      }

      if (nextState.done) {
        notifyDoneOnce();
      } else if (isSolo) {
        onSaveRef.current?.({ log: nextLog, vsAi: true });
      } else if (isLocal) {
        onSaveRef.current?.({ log: nextLog });
      }
    },
    [
      canInteract,
      state.board,
      log,
      isMail,
      gameId,
      isLive,
      transport,
      liveRound,
      isSolo,
      isLocal,
      notifyDoneOnce,
    ],
  );

  async function handleShare() {
    if (!out) return;
    playTap();
    hapticTap();
    const summary = state.done
      ? state.winner
        ? `Four in a Row · Player ${state.winner} wins!`
        : "Four in a Row · Draw!"
      : `Four in a Row · Move ${state.moves}`;
    const res = await shareTurn("Four in a Row", summary, out);
    setShareNote(
      res === "copied"
        ? "Link copied"
        : res === "failed"
          ? "Copy the link above"
          : "",
    );
  }

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Four in a Row",
      rulesText:
        "Drop discs into any of the seven columns. Connect four of your discs horizontally, vertically, or diagonally to win.",
      printable: false,
      onNewGame: handleNewGame,
    }),
    [handleNewGame],
  );

  useEffect(() => {
    publishCastSnapshot({
      kind: "connect4",
      gameId: "connect4",
      title: "Four in a Row",
      palette: "crimson",
      log: state.moves > 0 ? log : "",
      vsAi: isSolo,
    });
  }, [log, state.moves, isSolo]);

  const p1Label = isSolo
    ? "You"
    : isLive && myLivePlayer === 1
      ? "P1 (You)"
      : isMail && myMailPlayer === 1
        ? "P1 (You)"
        : "P1";
  const p2Label = isSolo
    ? "Bot"
    : isLive && myLivePlayer === 2
      ? "P2 (You)"
      : isMail && myMailPlayer === 2
        ? "P2 (You)"
        : "P2";

  const modeLabel = isSolo
    ? "Solo · vs Bot"
    : isLive
      ? `Live · P${myLivePlayer}`
      : isMail
        ? `By message · P${myMailPlayer}`
        : "Pass & play";

  const statusNode = (
    <div className="c4-status-pill" aria-label="Turn and players">
      <span
        className={`c4-player-tag p1${!state.done && state.turn === 1 ? " is-active" : ""}${state.winner === 1 ? " is-winner" : ""}`}
      >
        <span className="c4-token-glyph" aria-hidden="true">
          ◆
        </span>
        <strong>{p1Label}</strong>
      </span>
      <span className="c4-vs" aria-hidden="true">
        vs
      </span>
      <span
        className={`c4-player-tag p2${!state.done && state.turn === 2 ? " is-active" : ""}${state.winner === 2 ? " is-winner" : ""}`}
      >
        <span className="c4-token-glyph" aria-hidden="true">
          ●
        </span>
        <strong>{p2Label}</strong>
      </span>
    </div>
  );

  const winSet = useMemo(() => new Set(state.winLine ?? []), [state.winLine]);

  let bannerText = "";
  if (state.done) {
    if (state.draw) {
      bannerText = "Draw game — all 42 spaces filled.";
    } else if (isSolo) {
      bannerText = state.winner === 1 ? "You win!" : "Bot wins!";
    } else if (isLive) {
      bannerText =
        state.winner === myLivePlayer ? "You win!" : "Opponent wins!";
    } else {
      bannerText = `Player ${state.winner} wins!`;
    }
  } else if (isLive && !peerReady) {
    bannerText = "Syncing with opponent…";
  } else if (aiThinking) {
    bannerText = "Bot thinking…";
  } else if (isLive && state.turn !== myLivePlayer) {
    bannerText = "Waiting for opponent’s move…";
  } else if (isMail && out) {
    bannerText = "Move locked — send the link to your opponent.";
  }

  let actionBar: React.ReactNode;
  if (isMail) {
    if (out) {
      actionBar = (
        <>
          <button type="button" className="alt" onClick={handleNewGame}>
            New game
          </button>
          <button
            type="button"
            className="cta-primary"
            onClick={() => void handleShare()}
          >
            Share link
          </button>
        </>
      );
    } else if (error && fragment) {
      actionBar = (
        <button
          type="button"
          className="cta-primary"
          onClick={handleNewGame}
        >
          New game
        </button>
      );
    } else {
      actionBar = (
        <>
          <button type="button" className="alt" onClick={handleNewGame}>
            New game
          </button>
          <span className="c4-action-hint">
            {busy
              ? "Preparing move…"
              : state.done
                ? "Match finished"
                : "Tap a column to play"}
          </span>
        </>
      );
    }
  } else if (isLive) {
    actionBar = state.done ? (
      <button
        type="button"
        className="cta-primary"
        onClick={handleNewGame}
      >
        Rematch
      </button>
    ) : (
      <>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
        <span className="c4-action-hint">
          {!peerReady
            ? "Connecting…"
            : state.turn === myLivePlayer
              ? "Your turn — tap a column"
              : "Opponent’s turn…"}
        </span>
      </>
    );
  } else {
    actionBar = (
      <>
        <button
          type="button"
          className="alt"
          disabled={aiThinking || log.length === 0 || state.done}
          onClick={handleUndo}
        >
          Undo
        </button>
        <button
          type="button"
          className="cta-primary"
          onClick={handleNewGame}
        >
          {state.done ? "Rematch" : "New game"}
        </button>
      </>
    );
  }

  return (
    <GameFrame
      className="c4-frame"
      status={statusNode}
      modeLabel={modeLabel}
      menu={menu}
      actions={actionBar}
    >
      {inApp && (
        <div className="c4-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your
          match keys stay saved.
        </div>
      )}

      {error && (
        <p className="c4-error" role="alert">
          {error}
        </p>
      )}

      {needsSyncPass && (
        <form
          className="c4-pass-form"
          onSubmit={(e) => {
            e.preventDefault();
            setUnlockAttempt(syncPassInput);
          }}
        >
          <label htmlFor="c4SyncPass">Sync passphrase required</label>
          <div className="c4-pass-row">
            <input
              id="c4SyncPass"
              type="password"
              placeholder="Enter sync passphrase"
              value={syncPassInput}
              onChange={(e) => setSyncPassInput(e.target.value)}
            />
            <button type="submit" className="cta-primary">
              Unlock
            </button>
          </div>
        </form>
      )}

      {bannerText && (
        <div
          className={`c4-turn-banner${state.done ? " is-done" : ""}`}
          role="status"
        >
          {state.done ? <h3>{bannerText}</h3> : <span>{bannerText}</span>}
        </div>
      )}

      <div className="c4-board-stage">
        <div
          className="c4-board"
          role="group"
          aria-label="7 by 6 Four in a Row board"
        >
          {Array.from({ length: COLS }, (_, col) => {
            const landing = dropRow(state.board, col);
            const colDisabled = !canInteract || landing < 0;
            return (
              <button
                key={col}
                type="button"
                className={`c4-col-btn${!colDisabled ? " is-playable" : ""}`}
                disabled={colDisabled}
                aria-label={`Drop in column ${COL_LABELS[col]}${landing < 0 ? ", full" : ""}`}
                onClick={() => void handleDrop(col)}
              >
                {Array.from({ length: ROWS }, (_, row) => {
                  const idx = row * COLS + col;
                  const val = state.board[idx];
                  const isWin = winSet.has(idx);
                  const isLast = state.lastMove?.index === idx;
                  const isGhost = !colDisabled && landing === row;

                  const discClass = [
                    "c4-slot",
                    val === 1 ? "p1" : val === 2 ? "p2" : "empty",
                    isWin ? "is-win" : "",
                    isLast ? "is-last" : "",
                    isGhost
                      ? `is-ghost ghost-p${state.turn}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <span key={row} className="c4-cell" aria-hidden="true">
                      <span className={discClass}>
                        {val === 1 ? "◆" : val === 2 ? "●" : ""}
                      </span>
                    </span>
                  );
                })}
              </button>
            );
          })}
        </div>
      </div>

      {isMail && out && (
        <div className="c4-share-box">
          <label htmlFor="c4ShareOut">Send this turn link</label>
          <textarea
            id="c4ShareOut"
            rows={2}
            readOnly
            value={out}
            onFocus={(e) => e.currentTarget.select()}
          />
          {shareNote && <span className="c4-share-note">{shareNote}</span>}
        </div>
      )}
    </GameFrame>
  );
}
