import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyMove,
  createChessGame,
  isChessDraw,
  legalMovesFrom,
  replayChess,
  sqToAlgebraic,
  statusDescription,
  type ChessMove,
  type ChessState,
  type Color,
  type Piece,
  type PieceType,
  type PromoType,
} from "./engine";
import { chooseChessMove } from "./ai";
import {
  advanceEnvelope,
  createMatch,
  detectInAppBrowser,
  openEnvelope,
  PassphraseRequiredError,
} from "../../crypto/envelope";
import { shareBase } from "../../platform";
import { shareTurn } from "../../share";
import { GameFrame } from "../../components/GameFrame";
import type { GameMenuConfig } from "../../shell/gameMenu";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import type { LiveTransport } from "../../transport/types";
import { publishCastSnapshot } from "../../cast/sender";
import "./chess.css";

export type ChessSave = {
  moves: string[];
  vsAi?: boolean;
};

export type ChessGameProps = {
  mode: "solo" | "local" | "mail" | "live";
  transport?: LiveTransport;
  host?: boolean;
  fragment?: string;
  saved?: ChessSave;
  onSave?: (s: ChessSave) => void;
  onDone?: () => void;
};

type LiveChessMsg =
  | { type: "chess-ready" }
  | { type: "chess-start"; moves: string[] }
  | { type: "chess-move"; uci: string }
  | { type: "chess-reset" };

type MailChessPub = {
  moves: string[];
};

const PIECE_NAMES: Record<PieceType, string> = {
  p: "Pawn",
  n: "Knight",
  b: "Bishop",
  r: "Rook",
  q: "Queen",
  k: "King",
};

const PIECE_ORDER: Record<PieceType, number> = {
  q: 5,
  r: 4,
  b: 3,
  n: 2,
  p: 1,
  k: 0,
};

const PIECE_VAL: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

function ChessPieceSvg({ piece, className }: { piece: Piece; className?: string }) {
  const isW = piece.color === "w";
  const fill = isW ? "#f7edd4" : "#221e1a";
  const stroke = isW ? "#2b2116" : "#d9b76c";
  const detail = isW ? "#7a603e" : "#caa55a";
  const sw = "2";

  return (
    <svg
      viewBox="0 0 45 45"
      className={className ? `chess-piece-svg ${className}` : "chess-piece-svg"}
      aria-hidden="true"
    >
      {piece.type === "p" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="14" r="5.5" />
          <path d="M16 21.5c1.5 2.5 2.5 5 1 9.5h11c-1.5-4.5-.5-7 1-9.5-2-.8-4-1.2-6.5-1.2s-4.5.4-6.5 1.2z" />
          <path d="M13 35.5c0-2.5 3.5-4.5 9.5-4.5s9.5 2 9.5 4.5H13z" />
          <rect x="11.5" y="35.5" width="22" height="3.5" rx="1.5" />
        </g>
      )}
      {piece.type === "r" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 39h23v-3.5H11V39z" />
          <path d="M13.5 35.5l1.5-3.5h15l1.5 3.5h-18z" />
          <path d="M15 32V18h15v14H15z" />
          <path d="M15 18l-2-3.5h19L30 18H15z" />
          <path d="M13 14.5V9.5h3.8v2.6h3.5V9.5h4.4v2.6h3.5V9.5H32v5H13z" />
          <path d="M17.5 22h10M17.5 27h10" stroke={detail} strokeWidth="1.4" fill="none" />
        </g>
      )}
      {piece.type === "n" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 39h23v-3.5H11V39z" />
          <path d="M14 35.5c.8-5.5 3.2-9 5.5-11.5-2.2 0-4.8.8-6.8 1.5-1.2.4-2.5-.5-2.7-1.8-.2-1.5 1.1-3.2 2.5-4.7l4.8-5.3c.6-.7 1.3-2.5 1.4-4.2 1.8.3 3.2 1.4 4.2 2.6 4.2-.2 8.8 2.4 10.6 7.4 1.6 4.5 1.4 10.5.3 16H14z" />
          <circle cx="16.5" cy="17" r="1.2" fill={stroke} stroke="none" />
          <path d="M24 14.5c2.8 1.2 4.8 4.4 5.2 9.5" stroke={detail} strokeWidth="1.5" fill="none" />
        </g>
      )}
      {piece.type === "b" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 39h23v-3.5H11V39z" />
          <circle cx="22.5" cy="8.5" r="2.2" />
          <path d="M15.5 35.5c1-2.2 2.5-3.5 7-3.5s6 1.3 7 3.5h-14z" />
          <path d="M16 32c-2.5-4.5-2.5-11 6.5-20 9 9 9 15.5 6.5 20H16z" />
          <path d="M19 23.5h7M22.5 20v7" stroke={detail} strokeWidth="1.6" fill="none" />
        </g>
      )}
      {piece.type === "q" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="14" r="2" />
          <circle cx="15.5" cy="10" r="2" />
          <circle cx="22.5" cy="8.5" r="2.2" />
          <circle cx="29.5" cy="10" r="2" />
          <circle cx="36" cy="14" r="2" />
          <path d="M10.5 16l4 13h16l4-13-6.5 6.5-5.5-11-5.5 11L10.5 16z" />
          <path d="M13 33.5c1.5-1.8 4.5-2.8 9.5-2.8s8 1 9.5 2.8H13z" />
          <rect x="11.5" y="34" width="22" height="4.5" rx="1.5" />
          <path d="M15.5 29h14" stroke={detail} strokeWidth="1.5" fill="none" />
        </g>
      )}
      {piece.type === "k" && (
        <g fill={fill} stroke={stroke} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 6.5v6M19.5 9.5h6" stroke={stroke} strokeWidth="2.2" />
          <path d="M15.5 32c-4.5-3.5-6-9-3.2-13.2 2.4-3.5 7-2.8 10.2 1.2 3.2-4 7.8-4.7 10.2-1.2 2.8 4.2 1.3 9.7-3.2 13.2H15.5z" />
          <path d="M14 35.5c1.5-1.8 4-2.5 8.5-2.5s7 .7 8.5 2.5H14z" />
          <rect x="11.5" y="35.5" width="22" height="3.8" rx="1.5" />
          <path d="M22.5 20v11" stroke={detail} strokeWidth="1.5" fill="none" />
        </g>
      )}
    </svg>
  );
}

function sortCaptured(list: PieceType[]): PieceType[] {
  return [...list].sort((a, b) => PIECE_ORDER[b] - PIECE_ORDER[a]);
}

function materialBalance(state: ChessState): number {
  let diff = 0;
  for (const p of state.capturedByWhite) diff += PIECE_VAL[p];
  for (const p of state.capturedByBlack) diff -= PIECE_VAL[p];
  return diff;
}

const CHESS_RULES =
  "Standard FIDE Chess. Tap a piece to see legal moves, then tap a destination square. Castling, en passant, pawn promotion, 50-move rule, threefold repetition, and insufficient material draws are enforced.";

export default function ChessGame({
  mode,
  transport,
  host,
  fragment,
  saved,
  onSave,
  onDone,
}: ChessGameProps) {
  const isSolo = mode === "solo";
  const isLocal = mode === "local";
  const isMail = mode === "mail";
  const isLive = mode === "live";
  const inApp = isMail && detectInAppBrowser();

  const [state, setState] = useState<ChessState>(() => {
    if ((isSolo || isLocal) && saved?.moves?.length) {
      try {
        return replayChess(saved.moves);
      } catch {
        return createChessGame();
      }
    }
    return createChessGame();
  });

  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [promoTarget, setPromoTarget] = useState<{ from: number; to: number } | null>(null);
  const [flipped, setFlipped] = useState<boolean>(() => isLive && !host);
  const [aiThinking, setAiThinking] = useState(false);

  // Mail state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gameId, setGameId] = useState("");
  const [mailSeat, setMailSeat] = useState<0 | 1>(0);
  const [out, setOut] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [needsPass, setNeedsPass] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(undefined);

  // Live state
  const [peerReady, setPeerReady] = useState<boolean>(!isLive);

  const stateRef = useRef(state);
  stateRef.current = state;
  const doneSentRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const myColor: Color | null = isSolo
    ? "w"
    : isLive
      ? host
        ? "w"
        : "b"
      : isMail
        ? mailSeat === 0
          ? "w"
          : "b"
        : null;

  const notifyProgress = useCallback(
    (next: ChessState) => {
      if (next.status !== "active") {
        if (!doneSentRef.current) {
          doneSentRef.current = true;
          playWin();
          onDoneRef.current?.();
        }
        return;
      }
      if ((isSolo || isLocal) && next.moves.length > 0) {
        onSaveRef.current?.({
          moves: next.moves,
          ...(isSolo ? { vsAi: true } : {}),
        });
      }
    },
    [isSolo, isLocal],
  );

  // Mail envelope open
  useEffect(() => {
    if (!isMail || !fragment) return;
    let cancelled = false;
    setBusy(true);
    setNeedsPass(false);
    openEnvelope<MailChessPub, Record<string, never>>(fragment, unlockAttempt)
      .then((opened) => {
        if (cancelled) return;
        const replayed = replayChess(opened.publicState.moves ?? []);
        setError("");
        setGameId(opened.gameId);
        setMailSeat(opened.seat);
        setFlipped(opened.seat === 1);
        setState(replayed);
        if (replayed.status !== "active" && !doneSentRef.current) {
          doneSentRef.current = true;
          onDoneRef.current?.();
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof PassphraseRequiredError) {
          setNeedsPass(true);
        }
        setError(
          err instanceof Error
            ? err.message
            : "Could not open this chess link. Check the link and browser.",
        );
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isMail, fragment, unlockAttempt]);

  // Live transport subscription + ready/start handshake
  useEffect(() => {
    if (!isLive || !transport) return;
    setPeerReady(false);
    let guestAcked = false;
    let hostPeerAcked = false;
    const unsubMsg = transport.onMessage((payload) => {
      if (!payload || typeof payload !== "object") return;
      const msg = payload as LiveChessMsg;
      if (msg.type === "chess-ready") {
        setPeerReady(true);
        if (host && !hostPeerAcked) {
          hostPeerAcked = true;
          void transport.send({
            type: "chess-start",
            moves: stateRef.current.moves,
          } satisfies LiveChessMsg);
        }
        return;
      }
      if (msg.type === "chess-start") {
        setPeerReady(true);
        if (!host) {
          if (Array.isArray(msg.moves)) {
            try {
              const replayed = replayChess(msg.moves);
              setState(replayed);
              setSelectedSq(null);
              setPromoTarget(null);
              setError("");
            } catch {
              setError("Could not sync match state.");
            }
          }
          if (!guestAcked) {
            guestAcked = true;
            void transport.send({ type: "chess-ready" } satisfies LiveChessMsg);
          }
        }
        return;
      }
      if (msg.type === "chess-reset") {
        doneSentRef.current = false;
        setState(createChessGame());
        setSelectedSq(null);
        setPromoTarget(null);
        setError("");
        return;
      }
      if (msg.type === "chess-move" && typeof msg.uci === "string") {
        try {
          const next = applyMove(stateRef.current, msg.uci);
          setState(next);
          setSelectedSq(null);
          setPromoTarget(null);
          setError("");
          playTap();
          notifyProgress(next);
        } catch {
          setError("Received an out-of-sync move. Reset the table to continue.");
        }
      }
    });

    const unsubJoin = transport.onPeerJoin(() => {
      if (host) {
        void transport.send({
          type: "chess-start",
          moves: stateRef.current.moves,
        } satisfies LiveChessMsg);
      }
    });

    if (host) {
      void transport.send({
        type: "chess-start",
        moves: stateRef.current.moves,
      } satisfies LiveChessMsg);
    } else {
      void transport.send({ type: "chess-ready" } satisfies LiveChessMsg);
    }

    return () => {
      unsubMsg();
      unsubJoin();
    };
  }, [isLive, transport, host, notifyProgress]);

  // Solo AI turn effect
  useEffect(() => {
    if (!isSolo || state.status !== "active" || state.turn !== "b") {
      setAiThinking(false);
      return;
    }
    setAiThinking(true);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const uci = chooseChessMove(stateRef.current, 60);
      if (uci && !cancelled) {
        const next = applyMove(stateRef.current, uci);
        setState(next);
        setSelectedSq(null);
        setPromoTarget(null);
        playTap();
        notifyProgress(next);
      }
      if (!cancelled) setAiThinking(false);
    }, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isSolo, state, notifyProgress]);

  const handleNewGame = useCallback(() => {
    playTap();
    hapticTap();
    doneSentRef.current = false;
    setState(createChessGame());
    setSelectedSq(null);
    setPromoTarget(null);
    setAiThinking(false);
    setError("");
    setOut("");
    setShareNote("");
    setGameId("");
    setMailSeat(0);
    if (isSolo || isLocal) {
      onSaveRef.current?.({
        moves: [],
        ...(isSolo ? { vsAi: true } : {}),
      });
    }
    if (isLive && transport) {
      void transport.send({ type: "chess-reset" } satisfies LiveChessMsg);
    }
    if (isMail && fragment) {
      try {
        history.replaceState(null, "", location.pathname);
      } catch {
        // ignore history error
      }
    }
  }, [isSolo, isLocal, isLive, transport, isMail, fragment]);

  const handleUndo = useCallback(() => {
    if (aiThinking || state.moves.length === 0) return;
    if (!isSolo && !isLocal) return;
    playTap();
    hapticTap();
    const plies =
      isSolo && state.turn === "w" && state.moves.length >= 2 ? 2 : 1;
    const prevMoves = state.moves.slice(0, state.moves.length - plies);
    const prev = replayChess(prevMoves);
    doneSentRef.current = false;
    setState(prev);
    setSelectedSq(null);
    setPromoTarget(null);
    onSaveRef.current?.({
      moves: prevMoves,
      ...(isSolo ? { vsAi: true } : {}),
    });
  }, [aiThinking, isSolo, isLocal, state]);

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Chess",
      printable: false,
      rulesText: CHESS_RULES,
      onNewGame: handleNewGame,
    }),
    [handleNewGame],
  );

  useEffect(() => {
    publishCastSnapshot({
      kind: "chess",
      gameId: "chess",
      title: "Chess",
      palette: "gold",
      moves: state.moves,
      vsAi: isSolo,
    });
  }, [state.moves, isSolo]);

  const selectedMoves = useMemo<ChessMove[]>(() => {
    if (selectedSq === null || state.status !== "active") return [];
    return legalMovesFrom(state, selectedSq);
  }, [selectedSq, state]);

  const targetMoveMap = useMemo(() => {
    const map = new Map<number, ChessMove[]>();
    for (const m of selectedMoves) {
      const list = map.get(m.to) ?? [];
      list.push(m);
      map.set(m.to, list);
    }
    return map;
  }, [selectedMoves]);

  const boardLocked =
    busy ||
    aiThinking ||
    state.status !== "active" ||
    Boolean(out) ||
    (isLive && (!peerReady || state.turn !== myColor)) ||
    (isMail && (Boolean(fragment && !gameId) || state.turn !== myColor)) ||
    (isSolo && state.turn !== "w");

  async function commitUciMove(uci: string) {
    if (boardLocked) return;
    playTap();
    hapticTap();
    let next: ChessState;
    try {
      next = applyMove(state, uci);
    } catch {
      return;
    }

    setSelectedSq(null);
    setPromoTarget(null);

    if (isMail) {
      setBusy(true);
      setError("");
      try {
        if (!gameId) {
          const created = await createMatch<MailChessPub, Record<string, never>>(
            "chess",
            { moves: next.moves },
            {},
          );
          setGameId(created.gameId);
          setMailSeat(0);
          setOut(shareBase() + "#" + created.fragment);
        } else {
          const { fragment: nextFrag } = await advanceEnvelope<
            MailChessPub,
            Record<string, never>
          >(gameId, { moves: next.moves }, {});
          setOut(shareBase() + "#" + nextFrag);
        }
        setShareNote("");
        setState(next);
        notifyProgress(next);
      } catch {
        setError("Could not encrypt turn. Check browser storage.");
      } finally {
        setBusy(false);
      }
      return;
    }

    setState(next);
    notifyProgress(next);

    if (isLive && transport) {
      void transport.send({ type: "chess-move", uci } satisfies LiveChessMsg);
    }
  }

  function handleSquareTap(sq: number) {
    if (boardLocked || promoTarget) return;

    if (selectedSq !== null) {
      const candidates = targetMoveMap.get(sq);
      if (candidates && candidates.length > 0) {
        if (candidates.some((m) => m.promotion)) {
          setPromoTarget({ from: selectedSq, to: sq });
          return;
        }
        void commitUciMove(candidates[0].uci);
        return;
      }
      if (selectedSq === sq) {
        setSelectedSq(null);
        return;
      }
    }

    const piece = state.board[sq];
    if (piece && piece.color === state.turn) {
      playTap();
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  }

  async function handleShare() {
    if (!out) return;
    playTap();
    hapticTap();
    const msg =
      state.status !== "active"
        ? `Chess · ${statusDescription(state)}`
        : `Chess · Move ${state.fullmove} · Your turn`;
    const res = await shareTurn("Chess", msg, out);
    setShareNote(
      res === "copied"
        ? "Link copied"
        : res === "failed"
          ? "Copy the link above"
          : "",
    );
  }

  const displaySquares = useMemo(() => {
    const arr: number[] = [];
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = flipped ? 7 - vr : vr;
        const c = flipped ? 7 - vc : vc;
        arr.push((r << 3) | c);
      }
    }
    return arr;
  }, [flipped]);

  const topColor: Color = flipped ? "w" : "b";
  const bottomColor: Color = flipped ? "b" : "w";
  const balance = materialBalance(state);

  const renderCapturedStrip = (side: Color) => {
    // Pieces captured BY `side` (enemy pieces taken)
    const captured = sortCaptured(
      side === "w" ? state.capturedByWhite : state.capturedByBlack,
    );
    const adv = side === "w" ? balance : -balance;
    const isTurn = state.status === "active" && state.turn === side;
    return (
      <div className={`chess-player-bar${isTurn ? " active" : ""}`}>
        <span className="chess-player-tag">
          <span
            className={`chess-color-dot ${side === "w" ? "white" : "black"}`}
            aria-hidden="true"
          />
          <strong>
            {side === "w"
              ? isSolo
                ? "You (White)"
                : "White"
              : isSolo
                ? "Bot (Black)"
                : "Black"}
          </strong>
        </span>
        <div className="chess-captures" aria-label={`Captured by ${side === "w" ? "White" : "Black"}`}>
          {captured.map((pt, idx) => (
            <ChessPieceSvg
              key={`${pt}-${idx}`}
              piece={{ color: side === "w" ? "b" : "w", type: pt }}
              className="chess-cap-icon"
            />
          ))}
          {adv > 0 && <span className="chess-adv">+{adv}</span>}
        </div>
      </div>
    );
  };

  const modeLabel = isSolo
    ? "Solo · vs Bot"
    : isLocal
      ? "Pass & play"
      : isMail
        ? `By message · ${mailSeat === 0 ? "White" : "Black"}`
        : `Live · ${host ? "White" : "Black"}`;

  let statusText = statusDescription(state);
  if (isLive && !peerReady) {
    statusText = "Syncing table…";
  } else if (aiThinking) {
    statusText = "Bot thinking…";
  } else if (isLive && state.status === "active" && state.turn !== myColor) {
    statusText = `Waiting for ${state.turn === "w" ? "White" : "Black"}…`;
  } else if (isMail && out) {
    statusText = "Turn locked · share link";
  }

  const statusNode = (
    <span
      className={`game-status-pill${state.inCheck || state.status === "checkmate" ? " active" : ""}`}
      role="status"
    >
      {statusText}
    </span>
  );

  let actionBar: React.ReactNode;
  if (out) {
    actionBar = (
      <>
        <button
          type="button"
          className="cta-primary"
          onClick={() => void handleShare()}
        >
          {state.status !== "active" ? "Share result" : "Share turn"}
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else if (state.status !== "active") {
    actionBar = (
      <>
        <button
          type="button"
          className="alt"
          onClick={() => {
            playTap();
            setFlipped((f) => !f);
          }}
        >
          Flip
        </button>
        {(isSolo || isLocal) && state.moves.length > 0 && (
          <button
            type="button"
            className="alt"
            onClick={handleUndo}
            disabled={aiThinking}
          >
            Undo
          </button>
        )}
        <button type="button" className="cta-primary" onClick={handleNewGame}>
          Play again
        </button>
      </>
    );
  } else {
    actionBar = (
      <>
        <button
          type="button"
          className="alt"
          onClick={() => {
            playTap();
            setFlipped((f) => !f);
          }}
        >
          Flip
        </button>
        {(isSolo || isLocal) && (
          <button
            type="button"
            className="alt"
            disabled={aiThinking || state.moves.length === 0}
            onClick={handleUndo}
          >
            Undo
          </button>
        )}
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  }

  return (
    <GameFrame
      className="chess-frame"
      status={statusNode}
      modeLabel={modeLabel}
      menu={menu}
      actions={actionBar}
    >
      {inApp && (
        <div className="chess-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your match keys stay saved.
        </div>
      )}

      {error && (
        <p className="chess-error" role="alert">
          {error}
        </p>
      )}

      {needsPass && (
        <form
          className="chess-pass-form"
          onSubmit={(e) => {
            e.preventDefault();
            setUnlockAttempt(passInput);
          }}
        >
          <label htmlFor="chessSyncPass">
            <span>Sync passphrase required</span>
            <input
              id="chessSyncPass"
              type="password"
              placeholder="Enter sync passphrase"
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button type="submit" className="cta-primary" disabled={busy}>
            Unlock match
          </button>
        </form>
      )}

      {renderCapturedStrip(topColor)}

      <div className="chess-board-stage">
        <div className="chess-board-wrap">
          <div
            className="chess-board"
            role="grid"
            aria-label="Chessboard"
          >
            {displaySquares.map((sq) => {
              const r = sq >> 3;
              const c = sq & 7;
              const light = ((r + c) & 1) === 0;
              const piece = state.board[sq];
              const isSelected = selectedSq === sq;
              const isLast =
                state.lastMove &&
                (state.lastMove.from === sq || state.lastMove.to === sq);
              const targets = targetMoveMap.get(sq);
              const isTarget = Boolean(targets && targets.length > 0);
              const isKingInCheck =
                state.inCheck &&
                piece?.type === "k" &&
                piece.color === state.turn;
              const alg = sqToAlgebraic(sq);

              // Edge coordinate labels
              const showRank = flipped ? c === 7 : c === 0;
              const showFile = flipped ? r === 0 : r === 7;

              const pieceDesc = piece
                ? `${piece.color === "w" ? "White" : "Black"} ${PIECE_NAMES[piece.type]}`
                : "empty";

              return (
                <button
                  key={sq}
                  type="button"
                  role="gridcell"
                  data-sq={alg}
                  className={`chess-sq ${light ? "light" : "dark"}${isSelected ? " selected" : ""}${isLast ? " last" : ""}${isTarget ? (piece ? " cap-target" : " move-target") : ""}${isKingInCheck ? " in-check" : ""}`}
                  aria-label={`${alg}, ${pieceDesc}${isTarget ? ", legal move" : ""}`}
                  aria-pressed={isSelected || undefined}
                  onClick={() => handleSquareTap(sq)}
                >
                  {showRank && (
                    <span className="chess-coord-rank" aria-hidden="true">
                      {8 - r}
                    </span>
                  )}
                  {showFile && (
                    <span className="chess-coord-file" aria-hidden="true">
                      {"abcdefgh"[c]}
                    </span>
                  )}
                  {piece && <ChessPieceSvg piece={piece} />}
                  {isTarget && !piece && <span className="chess-dot" aria-hidden="true" />}
                  {isTarget && piece && <span className="chess-ring" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {promoTarget && (
            <div className="chess-promo-overlay" role="dialog" aria-label="Choose promotion piece">
              <div className="chess-promo-card">
                <h3 className="chess-promo-title">Promote pawn</h3>
                <div className="chess-promo-choices">
                  {(["q", "r", "b", "n"] as PromoType[]).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      className="chess-promo-btn"
                      aria-label={`Promote to ${PIECE_NAMES[pt]}`}
                      onClick={() => {
                        const uci =
                          sqToAlgebraic(promoTarget.from) +
                          sqToAlgebraic(promoTarget.to) +
                          pt;
                        void commitUciMove(uci);
                      }}
                    >
                      <ChessPieceSvg piece={{ color: state.turn, type: pt }} />
                      <span>{PIECE_NAMES[pt]}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="alt chess-promo-cancel"
                  onClick={() => setPromoTarget(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {renderCapturedStrip(bottomColor)}

      {state.status !== "active" && (
        <div className="chess-result-banner" role="status">
          <strong>{statusDescription(state)}</strong>
          <span>
            {isChessDraw(state.status)
              ? `${state.moves.length} plies played`
              : `${state.winner === "w" ? "White" : "Black"} victorious in ${state.fullmove} moves`}
          </span>
        </div>
      )}

      {out && (
        <div className="chess-share-box">
          <label htmlFor="chessOutLink">Send this turn link</label>
          <textarea
            id="chessOutLink"
            readOnly
            rows={2}
            value={out}
            onFocus={(e) => e.target.select()}
          />
          {shareNote && <span className="chess-share-note">{shareNote}</span>}
        </div>
      )}
    </GameFrame>
  );
}
