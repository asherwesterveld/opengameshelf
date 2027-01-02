import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import GameFrame from "../../components/GameFrame";
import type { GameMenuConfig } from "../../shell/gameMenu";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import {
  clearFlow,
  clonePaths,
  countConnectedPairs,
  countCoveredCells,
  generateFlow,
  isFlowWon,
  isOrthogonal,
  isPairConnected,
  pathsEqual,
  restoreFlow,
  serializeFlow,
  startAtCell,
  stepPipeToCell,
  tapCell,
  undoFlow,
  type FlowSave,
  type FlowSize,
  type FlowState,
} from "./engine";
import "./flow.css";

export type FlowGameProps = {
  seed?: number;
  saved?: FlowSave;
  onSave?: (save: FlowSave) => void;
  onDone?: () => void;
};

const RULES_TEXT =
  "Connect each matching pair of lettered nodes (A, B, C...) with a continuous pipe without crossing another pipe. Fill 100% of the board squares to win. Drag across squares or tap step-by-step; tap or drag back onto your own pipe to shorten it.";

const SIZES: FlowSize[] = [5, 6, 7];

function nextSeed(current: number): number {
  return (current % 256) + 1;
}

type DragSession = {
  pointerId: number;
  startCell: number;
  didDrag: boolean;
  beforePaths: Record<string, number[]>;
};

export default function FlowGame({
  seed = 1,
  saved,
  onSave,
  onDone,
}: FlowGameProps) {
  const [state, setState] = useState<FlowState>(() =>
    saved ? restoreFlow(saved) : generateFlow(seed, 5),
  );
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const ignoreNextClickRef = useRef(false);
  const doneCalledRef = useRef(false);

  useEffect(() => {
    if (saved) {
      setState(restoreFlow(saved));
    } else {
      setState(generateFlow(seed, 5));
    }
    dragRef.current = null;
    doneCalledRef.current = false;
  }, [seed, saved]);

  const won = isFlowWon(state);
  const connectedCount = countConnectedPairs(state);
  const coveredCells = countCoveredCells(state);
  const totalCells = state.size * state.size;
  const coveragePct = Math.round((coveredCells / totalCells) * 100);

  const commitState = useCallback(
    (next: FlowState) => {
      setState(next);
      if (isFlowWon(next)) {
        if (!doneCalledRef.current) {
          doneCalledRef.current = true;
          playWin();
          onDone?.();
        }
      } else {
        onSave?.(serializeFlow(next));
      }
    },
    [onDone, onSave],
  );

  const handleSizeChange = (newSize: FlowSize) => {
    if (newSize === state.size) return;
    hapticTap();
    playTap();
    doneCalledRef.current = false;
    dragRef.current = null;
    const fresh = generateFlow(state.seed, newSize);
    setState(fresh);
    onSave?.(serializeFlow(fresh));
  };

  const startNextPuzzle = useCallback(() => {
    hapticTap();
    playTap();
    doneCalledRef.current = false;
    dragRef.current = null;
    const fresh = generateFlow(nextSeed(state.seed), state.size);
    setState(fresh);
    onSave?.(serializeFlow(fresh));
  }, [onSave, state.seed, state.size]);

  const handleUndo = () => {
    if (state.history.length === 0 || won) return;
    hapticTap();
    playTap();
    const res = undoFlow(state);
    if (res.undone) {
      commitState(res.state);
    }
  };

  const handleClear = () => {
    if (Object.keys(state.paths).length === 0 || won) return;
    hapticTap();
    playTap();
    commitState(clearFlow(state));
  };

  const cellFromClientPoint = (clientX: number, clientY: number): number | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    const c = Math.min(state.size - 1, Math.max(0, Math.floor((x / rect.width) * state.size)));
    const r = Math.min(state.size - 1, Math.max(0, Math.floor((y / rect.height) * state.size)));
    return r * state.size + c;
  };

  const advanceDragTo = (current: FlowState, targetCell: number): FlowState => {
    if (current.activePairId === null) return current;
    const path = current.paths[String(current.activePairId)] ?? [];
    if (path.length === 0) return current;
    const tip = path[path.length - 1];
    if (tip === targetCell) return current;

    if (isOrthogonal(tip, targetCell, current.size)) {
      const res = stepPipeToCell(current, targetCell, false);
      return res.stepped ? res.state : current;
    }

    // Bridge diagonal corner drags smoothly when pointer skips a corner cell
    const r0 = Math.floor(tip / current.size);
    const c0 = tip % current.size;
    const r1 = Math.floor(targetCell / current.size);
    const c1 = targetCell % current.size;
    if (Math.abs(r1 - r0) === 1 && Math.abs(c1 - c0) === 1) {
      const bridges = [r0 * current.size + c1, r1 * current.size + c0];
      for (const mid of bridges) {
        const step1 = stepPipeToCell(current, mid, false);
        if (step1.stepped) {
          const step2 = stepPipeToCell(step1.state, targetCell, false);
          if (step2.stepped) return step2.state;
        }
      }
    }

    return current;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (won || e.button > 0) return;
    const cell = cellFromClientPoint(e.clientX, e.clientY);
    if (cell === null) return;

    ignoreNextClickRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic tests
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startCell: cell,
      didDrag: false,
      beforePaths: clonePaths(state.paths),
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId || won) return;
    const cell = cellFromClientPoint(e.clientX, e.clientY);
    if (cell === null) return;

    if (!session.didDrag) {
      if (cell === session.startCell) return;
      session.didDrag = true;
      hapticTap();
      setState((prev) => {
        const started = startAtCell(prev, session.startCell, false);
        if (started.activePairId === null) return prev;
        return advanceDragTo(started, cell);
      });
      return;
    }

    setState((prev) => advanceDragTo(prev, cell));
  };

  const finishPointerSession = (e: ReactPointerEvent<HTMLDivElement>) => {
    const session = dragRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (!session.didDrag) {
      hapticTap();
      playTap();
      const next = tapCell(state, session.startCell);
      commitState(next);
      return;
    }

    const changed = !pathsEqual(session.beforePaths, state.paths);
    if (changed) {
      playTap();
      const next: FlowState = {
        ...state,
        activePairId: null,
        history: [...state.history, session.beforePaths],
      };
      commitState(next);
    } else {
      setState((prev) => ({ ...prev, activePairId: null }));
    }
  };

  const handleCellClick = (cell: number) => {
    if (ignoreNextClickRef.current) {
      ignoreNextClickRef.current = false;
      return;
    }
    if (won) return;
    hapticTap();
    playTap();
    commitState(tapCell(state, cell));
  };

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Pipe Connect",
      rulesText: RULES_TEXT,
      printable: true,
      onNewGame: startNextPuzzle,
    }),
    [startNextPuzzle],
  );

  const pairLookup = useMemo(() => {
    const endpointMap = new Map<number, (typeof state.pairs)[number]>();
    const cellColorMap = new Map<number, string>();
    for (const p of state.pairs) {
      endpointMap.set(p.start, p);
      endpointMap.set(p.end, p);
      const path = state.paths[String(p.id)];
      if (path) {
        for (const c of path) cellColorMap.set(c, p.color);
      }
    }
    return { endpointMap, cellColorMap };
  }, [state.pairs, state.paths]);

  const activeTipCell = useMemo(() => {
    if (state.activePairId === null) return null;
    const p = state.paths[String(state.activePairId)];
    if (!p || p.length === 0) return null;
    return p[p.length - 1];
  }, [state.activePairId, state.paths]);

  const status = (
    <div className="fl-status-row">
      <div className="fl-size-tabs" role="group" aria-label="Grid size">
        {SIZES.map((sz) => (
          <button
            key={sz}
            type="button"
            className={sz === state.size ? "fl-size-btn active" : "fl-size-btn"}
            aria-pressed={sz === state.size}
            onClick={() => handleSizeChange(sz)}
          >
            {sz}×{sz}
          </button>
        ))}
      </div>
      <span className={won ? "game-status-pill active" : "game-status-pill"}>
        Flows {connectedCount}/{state.pairs.length} · Coverage {coveragePct}%
      </span>
    </div>
  );

  const actions = (
    <>
      <button
        type="button"
        className="alt"
        disabled={state.history.length === 0 || won}
        onClick={handleUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className="alt"
        disabled={Object.keys(state.paths).length === 0 || won}
        onClick={handleClear}
      >
        Clear
      </button>
      <button
        type="button"
        className="cta-primary"
        onClick={startNextPuzzle}
      >
        Next puzzle
      </button>
    </>
  );

  const vb = state.size * 100;

  return (
    <section className="fl-shell" aria-label="Pipe Connect">
      <GameFrame
        className="fl-frame"
        status={status}
        modeLabel="Solo"
        actions={actions}
        menu={menu}
      >
        <div className="fl-stage">
          {won ? (
            <div className="fl-win-banner" role="status">
              <h3>All pipes connected!</h3>
              <p>
                {state.size}×{state.size} Puzzle #{state.seed} solved with 100%
                coverage.
              </p>
            </div>
          ) : (
            <p className="fl-tip" role="status">
              {state.activePairId !== null
                ? `Stepping Pipe ${state.pairs[state.activePairId]?.label}: tap an adjacent cell or drag.`
                : `Puzzle #${state.seed} · Drag or tap between matching letters to cover every square.`}
            </p>
          )}

          <div className="fl-board-wrap">
            <div
              ref={boardRef}
              className="fl-board"
              style={{
                gridTemplateColumns: `repeat(${state.size}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${state.size}, minmax(0, 1fr))`,
              }}
              role="grid"
              aria-label={`Pipe Connect ${state.size} by ${state.size} board`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointerSession}
              onPointerCancel={finishPointerSession}
            >
              {Array.from({ length: totalCells }, (_, cell) => {
                const r = Math.floor(cell / state.size);
                const c = cell % state.size;
                const endpoint = pairLookup.endpointMap.get(cell);
                const pipeColor = pairLookup.cellColorMap.get(cell);
                const isTip = activeTipCell === cell;
                const canStepHere =
                  activeTipCell !== null &&
                  isOrthogonal(activeTipCell, cell, state.size);

                return (
                  <button
                    key={cell}
                    type="button"
                    className={[
                      "fl-cell",
                      pipeColor ? "fl-filled" : "",
                      isTip ? "fl-tip-cell" : "",
                      canStepHere ? "fl-step-hint" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      pipeColor
                        ? { backgroundColor: `${pipeColor}24` }
                        : undefined
                    }
                    aria-label={
                      endpoint
                        ? `Row ${r + 1} column ${c + 1}, node ${endpoint.label}`
                        : `Row ${r + 1} column ${c + 1}`
                    }
                    onClick={() => handleCellClick(cell)}
                  />
                );
              })}

              <svg
                className="fl-svg"
                viewBox={`0 0 ${vb} ${vb}`}
                aria-hidden="true"
              >
                {state.pairs.map((pair) => {
                  const path = state.paths[String(pair.id)] ?? [];
                  if (path.length < 2) return null;
                  const points = path
                    .map((cell) => {
                      const cx = (cell % state.size) * 100 + 50;
                      const cy = Math.floor(cell / state.size) * 100 + 50;
                      return `${cx},${cy}`;
                    })
                    .join(" ");
                  return (
                    <polyline
                      key={`pipe-${pair.id}`}
                      points={points}
                      fill="none"
                      stroke={pair.color}
                      strokeWidth={34}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={isPairConnected(pair, path) ? 0.95 : 0.78}
                    />
                  );
                })}

                {state.pairs.map((pair) => {
                  const path = state.paths[String(pair.id)];
                  const complete = isPairConnected(pair, path);
                  return [pair.start, pair.end].map((cell, idx) => {
                    const cx = (cell % state.size) * 100 + 50;
                    const cy = Math.floor(cell / state.size) * 100 + 50;
                    const isActiveEndpoint =
                      activeTipCell === cell ||
                      (state.activePairId === pair.id && path?.[0] === cell);
                    return (
                      <g key={`node-${pair.id}-${idx}`}>
                        {isActiveEndpoint && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={41}
                            fill="none"
                            stroke="#f2c45a"
                            strokeWidth={5}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={32}
                          fill={pair.color}
                          stroke={complete ? "#f3efe6" : "#191c1b"}
                          strokeWidth={complete ? 4 : 3}
                        />
                        <text
                          x={cx}
                          y={cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#191c1b"
                          fontSize={34}
                          fontWeight={800}
                          fontFamily="system-ui, sans-serif"
                        >
                          {pair.label}
                        </text>
                      </g>
                    );
                  });
                })}
              </svg>
            </div>
          </div>
        </div>
      </GameFrame>
    </section>
  );
}
