import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyCornerstoneMove,
  BOARD_SIZE,
  checkPlacement,
  createCornerstoneGame,
  encodeCornerstoneMove,
  flipOrientation,
  POLYOMINO_MAP,
  POLYOMINOES,
  replayCornerstone,
  rotateOrientation,
  seatHasLegalMove,
  STARTING_CORNERS,
  TOTAL_SQUARES,
  type CornerstoneState,
  type PieceOrientation,
  type SeatCount,
} from "./engine";
import { chooseCornerstoneMove } from "./ai";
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
import "./cornerstone.css";

export type CornerstoneSave = {
  seats: SeatCount;
  moves: string[];
  vsAi?: boolean;
};

export type CornerstoneGameProps = {
  mode: "solo" | "local" | "mail" | "live";
  seats?: number;
  seatIndex?: number;
  transport?: LiveTransport;
  host?: boolean;
  fragment?: string;
  saved?: CornerstoneSave;
  onSave?: (s: CornerstoneSave) => void;
  onDone?: () => void;
};

type LiveMsg =
  | { type: "ready"; seatIndex?: number }
  | { type: "start"; seats: SeatCount; seatIndex?: number; moves?: string[] }
  | { type: "move"; move: string }
  | { type: "reset" };

type MailPub = {
  seats: 2;
  moves: string[];
};

const SEAT_LABELS = ["Olive", "Gold", "Teal", "Plum"] as const;

const CORNERSTONE_RULES =
  "Each player has 21 polyomino pieces (89 squares). Your first piece must cover your starting corner. Each later piece must touch one of your own corners diagonally without touching your own color along an edge. Score squares placed (+15 for placing all 21, +5 more if the 1-square piece is last).";

function defaultAnchorForSeat(
  seat: number,
  orient: PieceOrientation,
): [number, number] {
  const [sr, sc] = STARTING_CORNERS[seat] ?? [0, 0];
  const r = sr === 0 ? 0 : BOARD_SIZE - orient.height;
  const c = sc === 0 ? 0 : BOARD_SIZE - orient.width;
  return [Math.max(0, r), Math.max(0, c)];
}

function clampAnchor(
  r: number,
  c: number,
  orient: PieceOrientation,
): [number, number] {
  return [
    Math.max(0, Math.min(BOARD_SIZE - orient.height, r)),
    Math.max(0, Math.min(BOARD_SIZE - orient.width, c)),
  ];
}

function MiniPieceSvg({
  orient,
  seat,
}: {
  orient: PieceOrientation;
  seat: number;
}) {
  const pad = 0.2;
  const w = orient.width + pad * 2;
  const h = orient.height + pad * 2;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`cs-mini-svg cs-seat-fill-${seat}`}
      aria-hidden="true"
    >
      {orient.cells.map(([r, c], idx) => (
        <rect
          key={idx}
          x={c + pad + 0.06}
          y={r + pad + 0.06}
          width={0.88}
          height={0.88}
          rx={0.14}
        />
      ))}
    </svg>
  );
}

export default function CornerstoneGame({
  mode,
  seats = 2,
  seatIndex,
  transport,
  host,
  fragment,
  saved,
  onSave,
  onDone,
}: CornerstoneGameProps) {
  const isSolo = mode === "solo";
  const isLocal = mode === "local";
  const isMail = mode === "mail";
  const isLive = mode === "live";
  const inApp = isMail && detectInAppBrowser();

  const mailSeatViolation = isMail && seats !== 2;
  const initialSeats: SeatCount =
    isMail
      ? 2
      : saved?.seats === 2 || saved?.seats === 3 || saved?.seats === 4
        ? saved.seats
        : seats === 3 || seats === 4
          ? seats
          : 2;

  const [state, setState] = useState<CornerstoneState>(() => {
    if ((isSolo || isLocal) && saved?.moves?.length) {
      try {
        return replayCornerstone(initialSeats, saved.moves);
      } catch {
        return createCornerstoneGame(initialSeats);
      }
    }
    return createCornerstoneGame(initialSeats);
  });

  const [selectedPieceId, setSelectedPieceId] = useState<string>("p19");
  const [orientation, setOrientation] = useState<number>(0);
  const [anchor, setAnchor] = useState<[number, number]>(() => [0, 0]);
  const [aiThinking, setAiThinking] = useState(false);

  // Mail state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() =>
    mailSeatViolation
      ? "By message is strictly 2-player only. Select 2 players to play by message."
      : "",
  );
  const [gameId, setGameId] = useState("");
  const [mailSeat, setMailSeat] = useState<0 | 1>(0);
  const [out, setOut] = useState("");
  const [shareNote, setShareNote] = useState("");
  const [needsPass, setNeedsPass] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [unlockAttempt, setUnlockAttempt] = useState<string | undefined>(undefined);

  // Live state
  const [liveSeat, setLiveSeat] = useState<number>(() =>
    seatIndex !== undefined ? seatIndex : host ? 0 : 1,
  );
  const [peerReady, setPeerReady] = useState<boolean>(!isLive);

  const stateRef = useRef(state);
  stateRef.current = state;
  const doneSentRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const peerSeatsRef = useRef<Map<string, number>>(new Map());

  const activePlayer = state.turn;
  const mySeat: number | null = isSolo
    ? 0
    : isLive
      ? liveSeat
      : isMail
        ? mailSeat
        : null;

  const notifyProgress = useCallback(
    (next: CornerstoneState) => {
      if (next.done) {
        if (!doneSentRef.current) {
          doneSentRef.current = true;
          playWin();
          onDoneRef.current?.();
        }
        return;
      }
      if ((isSolo || isLocal) && next.moves.length > 0) {
        onSaveRef.current?.({
          seats: next.seats,
          moves: next.moves,
          ...(isSolo ? { vsAi: true } : {}),
        });
      }
    },
    [isSolo, isLocal],
  );

  // Ensure selected piece is always valid for current turn player
  useEffect(() => {
    if (state.done) return;
    const used = new Set(state.usedPieces[state.turn]);
    if (used.has(selectedPieceId)) {
      const nextPiece = [...POLYOMINOES].reverse().find((p) => !used.has(p.id));
      if (nextPiece) {
        setSelectedPieceId(nextPiece.id);
        setOrientation(0);
        if (state.placedSquares[state.turn] === 0) {
          setAnchor(defaultAnchorForSeat(state.turn, nextPiece.orientations[0]));
        }
      }
    } else if (state.placedSquares[state.turn] === 0) {
      const def = POLYOMINO_MAP[selectedPieceId];
      if (def) {
        const orient = def.orientations[orientation] ?? def.orientations[0];
        setAnchor(defaultAnchorForSeat(state.turn, orient));
      }
    }
  }, [state.turn, state.done, state.usedPieces, state.placedSquares, selectedPieceId, orientation]);

  // Mail open envelope
  useEffect(() => {
    if (!isMail || !fragment || mailSeatViolation) return;
    let cancelled = false;
    setBusy(true);
    setNeedsPass(false);
    openEnvelope<MailPub, Record<string, never>>(fragment, unlockAttempt)
      .then((opened) => {
        if (cancelled) return;
        if (opened.publicState.seats !== 2) {
          setError("By message Cornerstone supports 2 players only.");
          return;
        }
        const replayed = replayCornerstone(2, opened.publicState.moves ?? []);
        setError("");
        setGameId(opened.gameId);
        setMailSeat(opened.seat);
        setState(replayed);
        if (replayed.done && !doneSentRef.current) {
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
            : "Could not open this Cornerstone link.",
        );
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isMail, fragment, mailSeatViolation, unlockAttempt]);

  // Live transport subscription + start handshake
  // CRITICAL: NEVER re-broadcast incoming guest moves when transport.kind === "ble"
  // (and Trystero is full-mesh so each player sends once directly).
  useEffect(() => {
    if (!isLive || !transport) return;
    setPeerReady(false);
    peerSeatsRef.current.clear();
    let guestAcked = false;

    const assignSeatForPeer = (peerId: string, requestedSeat?: number): number => {
      const existing = peerSeatsRef.current.get(peerId);
      if (existing !== undefined) return existing;
      if (
        typeof requestedSeat === "number" &&
        Number.isInteger(requestedSeat) &&
        requestedSeat >= 1 &&
        requestedSeat < stateRef.current.seats &&
        ![...peerSeatsRef.current.values()].includes(requestedSeat)
      ) {
        peerSeatsRef.current.set(peerId, requestedSeat);
        return requestedSeat;
      }
      const usedSeats = new Set(peerSeatsRef.current.values());
      let nextIdx = 1;
      while (usedSeats.has(nextIdx)) nextIdx++;
      peerSeatsRef.current.set(peerId, nextIdx);
      return nextIdx;
    };

    const unsubMsg = transport.onMessage((payload, peerId) => {
      if (!payload || typeof payload !== "object") return;
      const msg = payload as LiveMsg;

      if (msg.type === "ready") {
        setPeerReady(true);
        if (host) {
          const assigned = assignSeatForPeer(peerId, msg.seatIndex);
          void transport.send(
            {
              type: "start",
              seats: stateRef.current.seats,
              seatIndex: assigned,
              moves: stateRef.current.moves,
            } satisfies LiveMsg,
            peerId,
          );
        }
        return;
      }

      if (msg.type === "start") {
        if (!host) {
          const preassigned = seatIndex !== undefined && seatIndex > 0;
          if (
            preassigned &&
            typeof msg.seatIndex === "number" &&
            msg.seatIndex !== seatIndex
          ) {
            return;
          }
          setPeerReady(true);
          if (!preassigned && typeof msg.seatIndex === "number" && msg.seatIndex > 0) {
            setLiveSeat(msg.seatIndex);
          }
          const targetSeats: SeatCount =
            msg.seats === 3 || msg.seats === 4 ? msg.seats : 2;
          if (Array.isArray(msg.moves)) {
            try {
              const synced = replayCornerstone(targetSeats, msg.moves);
              setState(synced);
              setError("");
            } catch {
              setError("Could not sync match state.");
            }
          }
          if (!guestAcked) {
            guestAcked = true;
            const myAssigned = preassigned ? seatIndex : msg.seatIndex;
            void transport.send({
              type: "ready",
              ...(typeof myAssigned === "number" && myAssigned > 0
                ? { seatIndex: myAssigned }
                : {}),
            } satisfies LiveMsg);
          }
        }
        return;
      }

      if (msg.type === "reset") {
        doneSentRef.current = false;
        setState(createCornerstoneGame(stateRef.current.seats));
        setError("");
        return;
      }

      if (msg.type === "move" && typeof msg.move === "string") {
        try {
          const next = applyCornerstoneMove(stateRef.current, msg.move);
          setState(next);
          setError("");
          playTap();
          notifyProgress(next);
        } catch {
          setError("Received an out-of-sync move. Reset the table to continue.");
        }
      }
    });

    const unsubJoin = transport.onPeerJoin((peerId) => {
      if (host) {
        setPeerReady(true);
        const assigned = assignSeatForPeer(peerId);
        void transport.send(
          {
            type: "start",
            seats: stateRef.current.seats,
            seatIndex: assigned,
            moves: stateRef.current.moves,
          } satisfies LiveMsg,
          peerId,
        );
      }
    });

    if (!host) {
      void transport.send({
        type: "ready",
        ...(seatIndex !== undefined && seatIndex > 0 ? { seatIndex } : {}),
      } satisfies LiveMsg);
    }

    return () => {
      unsubMsg();
      unsubJoin();
    };
  }, [isLive, transport, host, seatIndex, notifyProgress]);

  // Solo AI turn effect (controls seats 1..seats-1)
  useEffect(() => {
    if (!isSolo || state.done || state.turn === 0) {
      setAiThinking(false);
      return;
    }
    setAiThinking(true);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const move = chooseCornerstoneMove(stateRef.current, 18);
      const next = applyCornerstoneMove(stateRef.current, move ?? "pass");
      if (!cancelled) {
        setState(next);
        playTap();
        notifyProgress(next);
        setAiThinking(false);
      }
    }, 110);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isSolo, state, notifyProgress]);

  const handleNewGame = useCallback(() => {
    playTap();
    hapticTap();
    doneSentRef.current = false;
    const fresh = createCornerstoneGame(initialSeats);
    setState(fresh);
    setSelectedPieceId("p19");
    setOrientation(0);
    setAnchor(defaultAnchorForSeat(0, POLYOMINO_MAP.p19.orientations[0]));
    setAiThinking(false);
    setError(
      mailSeatViolation
        ? "By message is strictly 2-player only. Select 2 players to play by message."
        : "",
    );
    setOut("");
    setShareNote("");
    setGameId("");
    setMailSeat(0);
    if (isSolo || isLocal) {
      onSaveRef.current?.({
        seats: initialSeats,
        moves: [],
        ...(isSolo ? { vsAi: true } : {}),
      });
    }
    if (isLive && transport) {
      void transport.send({ type: "reset" } satisfies LiveMsg);
    }
    if (isMail && fragment) {
      try {
        history.replaceState(null, "", location.pathname);
      } catch {
        // ignore history error
      }
    }
  }, [initialSeats, mailSeatViolation, isSolo, isLocal, isLive, transport, isMail, fragment]);

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Cornerstone",
      printable: false,
      rulesText: CORNERSTONE_RULES,
      onNewGame: handleNewGame,
    }),
    [handleNewGame],
  );

  useEffect(() => {
    publishCastSnapshot({
      kind: "cornerstone",
      gameId: "cornerstone",
      title: "Cornerstone",
      palette: "olive",
      seats: state.seats,
      moves: state.moves,
      vsAi: isSolo,
    });
  }, [state.seats, state.moves, isSolo]);

  const selectedDef = POLYOMINO_MAP[selectedPieceId] ?? POLYOMINOES[0];
  const safeOrientation = orientation % selectedDef.orientations.length;
  const activeOrient = selectedDef.orientations[safeOrientation];

  const placementCheck = useMemo(() => {
    if (state.done) return { ok: false as const, reason: "Game finished" };
    return checkPlacement(
      state,
      activePlayer,
      selectedDef.id,
      safeOrientation,
      anchor[0],
      anchor[1],
    );
  }, [state, activePlayer, selectedDef.id, safeOrientation, anchor]);

  const ghostCellsMap = useMemo(() => {
    const map = new Map<number, boolean>();
    for (const [dr, dc] of activeOrient.cells) {
      const r = anchor[0] + dr;
      const c = anchor[1] + dc;
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) {
        map.set(r * BOARD_SIZE + c, true);
      }
    }
    return map;
  }, [activeOrient, anchor]);

  const turnLocked =
    mailSeatViolation ||
    busy ||
    aiThinking ||
    state.done ||
    Boolean(out) ||
    (isLive && (!peerReady || state.turn !== mySeat)) ||
    (isMail && (Boolean(fragment && !gameId) || state.turn !== mySeat)) ||
    (isSolo && state.turn !== 0);

  const canPass =
    !turnLocked && !state.done && !seatHasLegalMove(state, activePlayer);

  async function commitMove(moveStr: string) {
    if (turnLocked) return;
    playTap();
    hapticTap();
    let next: CornerstoneState;
    try {
      next = applyCornerstoneMove(state, moveStr);
    } catch {
      return;
    }

    if (isMail) {
      setBusy(true);
      setError("");
      try {
        if (!gameId) {
          const created = await createMatch<MailPub, Record<string, never>>(
            "cornerstone",
            { seats: 2, moves: next.moves },
            {},
          );
          setGameId(created.gameId);
          setMailSeat(0);
          setOut(shareBase() + "#" + created.fragment);
        } else {
          const { fragment: nextFrag } = await advanceEnvelope<
            MailPub,
            Record<string, never>
          >(gameId, { seats: 2, moves: next.moves }, {});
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
      void transport.send({ type: "move", move: moveStr } satisfies LiveMsg);
    }
  }

  function handleCellTap(r: number, c: number) {
    if (turnLocked) return;
    playTap();
    const targetR = r - Math.floor(activeOrient.height / 2);
    const targetC = c - Math.floor(activeOrient.width / 2);
    setAnchor(clampAnchor(targetR, targetC, activeOrient));
  }

  function nudge(dr: number, dc: number) {
    if (turnLocked) return;
    playTap();
    setAnchor(([r, c]) => clampAnchor(r + dr, c + dc, activeOrient));
  }

  function handleRotate() {
    if (turnLocked) return;
    playTap();
    const nextO = rotateOrientation(selectedDef.id, safeOrientation);
    const nextOrient = selectedDef.orientations[nextO];
    setOrientation(nextO);
    setAnchor(([r, c]) => clampAnchor(r, c, nextOrient));
  }

  function handleFlip() {
    if (turnLocked) return;
    playTap();
    const nextO = flipOrientation(selectedDef.id, safeOrientation);
    const nextOrient = selectedDef.orientations[nextO];
    setOrientation(nextO);
    setAnchor(([r, c]) => clampAnchor(r, c, nextOrient));
  }

  async function handleShare() {
    if (!out) return;
    playTap();
    hapticTap();
    const msg = state.done
      ? `Cornerstone · Final score ${state.scores.join("–")}`
      : `Cornerstone · Move ${state.moves.length} · Your turn`;
    const res = await shareTurn("Cornerstone", msg, out);
    setShareNote(
      res === "copied"
        ? "Link copied"
        : res === "failed"
          ? "Copy the link above"
          : "",
    );
  }

  const remainingPieces = useMemo(() => {
    const used = new Set(state.usedPieces[activePlayer] ?? []);
    return [...POLYOMINOES].reverse().filter((p) => !used.has(p.id));
  }, [state.usedPieces, activePlayer]);

  const cornerMap = useMemo(() => {
    const map = new Map<number, number>();
    for (let s = 0; s < state.seats; s++) {
      const [sr, sc] = STARTING_CORNERS[s];
      map.set(sr * BOARD_SIZE + sc, s);
    }
    return map;
  }, [state.seats]);

  const modeLabel = isSolo
    ? `Solo · ${state.seats}P`
    : isLocal
      ? `Pass & play · ${state.seats}P`
      : isMail
        ? `By message · P${mailSeat + 1}`
        : `Live · P${liveSeat + 1}`;

  const statusNode = (
    <div className="cs-scoreboard-pill" aria-label="Scores">
      {state.scores.map((sc, idx) => {
        const isTurn = !state.done && state.turn === idx;
        return (
          <span
            key={idx}
            className={`cs-score-chip cs-seat-${idx}${isTurn ? " active" : ""}${state.blocked[idx] ? " blocked" : ""}`}
            aria-label={`Player ${idx + 1} (${SEAT_LABELS[idx]}): ${sc} points${state.blocked[idx] ? ", blocked" : ""}`}
          >
            <span className={`cs-dot cs-seat-bg-${idx}`} aria-hidden="true" />
            <strong>P{idx + 1}</strong>
            <span>{sc}</span>
          </span>
        );
      })}
    </div>
  );

  let actionBar: React.ReactNode;
  if (mailSeatViolation) {
    actionBar = (
      <button type="button" className="alt" onClick={() => window.history.back()}>
        Back
      </button>
    );
  } else if (out) {
    actionBar = (
      <>
        <button
          type="button"
          className="cta-primary"
          onClick={() => void handleShare()}
        >
          {state.done ? "Share result" : "Share turn"}
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else if (state.done) {
    actionBar = (
      <button type="button" className="cta-primary" onClick={handleNewGame}>
        Play again
      </button>
    );
  } else if (isLive && !peerReady) {
    actionBar = (
      <>
        <button type="button" className="cta-primary" disabled>
          Syncing table…
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else if (aiThinking) {
    actionBar = (
      <>
        <button type="button" className="cta-primary" disabled>
          Bot P{state.turn + 1} thinking…
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else if (turnLocked) {
    actionBar = (
      <>
        <button type="button" className="cta-primary" disabled>
          Waiting for P{state.turn + 1}…
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else if (canPass) {
    actionBar = (
      <>
        <button
          type="button"
          className="cta-primary"
          onClick={() => void commitMove("pass")}
        >
          Pass
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  } else {
    actionBar = (
      <>
        <button
          type="button"
          className="cta-primary"
          disabled={!placementCheck.ok}
          onClick={() =>
            void commitMove(
              encodeCornerstoneMove(
                selectedDef.id,
                safeOrientation,
                anchor[0],
                anchor[1],
              ),
            )
          }
        >
          Place ({selectedDef.size})
        </button>
        <button type="button" className="alt" onClick={handleNewGame}>
          New game
        </button>
      </>
    );
  }

  return (
    <GameFrame
      className="cs-frame"
      status={statusNode}
      modeLabel={modeLabel}
      menu={menu}
      actions={actionBar}
    >
      {inApp && (
        <div className="cs-banner" role="alert">
          In-app browser detected. Open this link in Safari or Chrome so your match keys stay saved.
        </div>
      )}

      {error && (
        <p className="cs-error" role="alert">
          {error}
        </p>
      )}

      {needsPass && (
        <form
          className="cs-pass-form"
          onSubmit={(e) => {
            e.preventDefault();
            setUnlockAttempt(passInput);
          }}
        >
          <label htmlFor="csSyncPass">
            <span>Sync passphrase required</span>
            <input
              id="csSyncPass"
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

      <div className="cs-board-stage">
        <div className="cs-board-wrap">
          <div
            className="cs-grid"
            role="grid"
            aria-label="Cornerstone 20 by 20 board"
          >
            {state.board.map((owner, idx) => {
              const r = Math.floor(idx / BOARD_SIZE);
              const c = idx % BOARD_SIZE;
              const isGhost = !turnLocked && !state.done && ghostCellsMap.has(idx);
              const cornerSeat = cornerMap.get(idx);

              let cls = "cs-cell";
              if (owner !== -1) cls += ` cs-occupied cs-seat-bg-${owner}`;
              if (isGhost) {
                cls += placementCheck.ok ? " cs-ghost-valid" : " cs-ghost-invalid";
              }
              if (owner === -1 && cornerSeat !== undefined) {
                cls += ` cs-start-corner cs-corner-seat-${cornerSeat}`;
              }

              return (
                <button
                  key={idx}
                  type="button"
                  role="gridcell"
                  className={cls}
                  aria-label={`Row ${r + 1} Col ${c + 1}${owner !== -1 ? `, Player ${owner + 1}` : cornerSeat !== undefined ? `, Player ${cornerSeat + 1} start` : ""}`}
                  onClick={() => handleCellTap(r, c)}
                >
                  {owner === -1 && cornerSeat !== undefined && !isGhost && (
                    <span className="cs-corner-pip" aria-hidden="true">
                      ◆
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {state.done ? (
        <div className="cs-result-card" role="status">
          <h3 className="cs-result-title">
            {state.winners.length > 1
              ? `Tie · ${state.winners.map((w) => `P${w + 1}`).join(" & ")}`
              : `Player ${state.winners[0] + 1} wins!`}
          </h3>
          <div className="cs-result-scores">
            {state.scores.map((sc, i) => (
              <span key={i} className="cs-result-item">
                <span className={`cs-dot cs-seat-bg-${i}`} aria-hidden="true" />
                P{i + 1}: <strong>{sc}</strong> ({state.placedSquares[i]}/{TOTAL_SQUARES})
              </span>
            ))}
          </div>
        </div>
      ) : (
        !turnLocked && (
          <div className="cs-controls-dock">
            <div className="cs-toolbar">
              <div className="cs-nudge-group" aria-label="Nudge piece">
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Nudge left"
                  onClick={() => nudge(0, -1)}
                >
                  ◄
                </button>
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Nudge up"
                  onClick={() => nudge(-1, 0)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Nudge down"
                  onClick={() => nudge(1, 0)}
                >
                  ▼
                </button>
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Nudge right"
                  onClick={() => nudge(0, 1)}
                >
                  ►
                </button>
              </div>

              <span
                className={`cs-hint-pill ${placementCheck.ok ? "valid" : "invalid"}`}
                role="status"
              >
                {placementCheck.ok ? "Ready" : placementCheck.reason}
              </span>

              <div className="cs-orient-group">
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Rotate piece"
                  title="Rotate"
                  onClick={handleRotate}
                >
                  ↻
                </button>
                <button
                  type="button"
                  className="cs-tool-btn"
                  aria-label="Flip piece"
                  title="Flip"
                  onClick={handleFlip}
                >
                  ⇄
                </button>
              </div>
            </div>

            <div
              className="cs-tray"
              role="listbox"
              aria-label={`Player ${activePlayer + 1} remaining pieces (${remainingPieces.length})`}
            >
              {remainingPieces.map((piece) => {
                const isSel = piece.id === selectedDef.id;
                const orient = isSel
                  ? activeOrient
                  : piece.orientations[0];
                return (
                  <button
                    key={piece.id}
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    aria-label={`${piece.name}, ${piece.size} squares`}
                    className={`cs-tray-item${isSel ? " selected" : ""}`}
                    onClick={() => {
                      playTap();
                      const nextO = 0;
                      const nextOrient = piece.orientations[nextO];
                      setSelectedPieceId(piece.id);
                      setOrientation(nextO);
                      if (state.placedSquares[activePlayer] === 0) {
                        setAnchor(defaultAnchorForSeat(activePlayer, nextOrient));
                      } else {
                        setAnchor(([r, c]) => clampAnchor(r, c, nextOrient));
                      }
                    }}
                  >
                    <MiniPieceSvg orient={orient} seat={activePlayer} />
                    <span className="cs-tray-size">{piece.size}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}

      {out && (
        <div className="cs-share-box">
          <label htmlFor="csOutLink">Send this turn link</label>
          <textarea
            id="csOutLink"
            readOnly
            rows={2}
            value={out}
            onFocus={(e) => e.target.select()}
          />
          {shareNote && <span className="cs-share-note">{shareNote}</span>}
        </div>
      )}
    </GameFrame>
  );
}
