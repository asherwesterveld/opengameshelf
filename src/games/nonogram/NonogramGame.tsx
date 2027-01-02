import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import GameFrame from "../../components/GameFrame";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import {
  cloneNonogramGrid,
  countCluesTotal,
  countFilledCells,
  createEmptyGrid,
  deserializeNonogramGrid,
  generateNonogram,
  getColumn,
  gridsEqual,
  isLineSatisfied,
  isNonogramSolved,
  normalizeSeed,
  serializeNonogramGrid,
  type NonogramCell,
  type NonogramGrid,
  type NonogramSave,
  type NonogramSize,
} from "./engine";
import "./nonogram.css";

export type NonogramGameProps = {
  seed?: number;
  saved?: NonogramSave;
  onSave?: (s: NonogramSave) => void;
  onDone?: () => void;
};

type ToolMode = "fill" | "mark";

const SIZES: readonly NonogramSize[] = [5, 8, 10];

const NONOGRAM_RULES =
  "Fill squares (■) so each row and column matches its run-length clues in order, separated by at least one blank square. Use Mark (×) to rule out empty cells. Any grid matching all row and column clues wins.";

function nextSeed(current: number): number {
  return (current % 256) + 1;
}

export default function NonogramGame({
  seed: propSeed,
  saved,
  onSave,
  onDone,
}: NonogramGameProps) {
  const initialSize: NonogramSize = saved?.size ?? 8;
  const initialSeed = normalizeSeed(saved?.seed ?? propSeed ?? 1);

  const [size, setSize] = useState<NonogramSize>(initialSize);
  const [puzzleSeed, setPuzzleSeed] = useState<number>(initialSeed);
  const [tool, setTool] = useState<ToolMode>("fill");
  const [grid, setGrid] = useState<NonogramGrid>(() => {
    if (saved) {
      const restored = deserializeNonogramGrid(saved.grid, saved.size);
      if (restored) return restored;
    }
    return createEmptyGrid(initialSize);
  });
  const [undoStack, setUndoStack] = useState<NonogramGrid[]>([]);
  const [checkedMsg, setCheckedMsg] = useState<string>("");
  const [showErrors, setShowErrors] = useState(false);

  const puzzle = useMemo(
    () => generateNonogram(puzzleSeed, size),
    [puzzleSeed, size],
  );

  const solved = useMemo(
    () => isNonogramSolved(grid, puzzle.rowClues, puzzle.colClues),
    [grid, puzzle.rowClues, puzzle.colClues],
  );

  const totalTarget = useMemo(
    () => countCluesTotal(puzzle.rowClues),
    [puzzle.rowClues],
  );
  const filledCount = useMemo(() => countFilledCells(grid), [grid]);

  const rowSatisfied = useMemo(
    () =>
      puzzle.rowClues.map((clues, r) => isLineSatisfied(grid[r], clues)),
    [grid, puzzle.rowClues],
  );
  const colSatisfied = useMemo(
    () =>
      puzzle.colClues.map((clues, c) =>
        isLineSatisfied(getColumn(grid, c), clues),
      ),
    [grid, puzzle.colClues],
  );

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const didNotifyDoneRef = useRef(false);

  useEffect(() => {
    if (solved && !didNotifyDoneRef.current) {
      didNotifyDoneRef.current = true;
      setShowErrors(false);
      setCheckedMsg("Puzzle solved!");
      playWin();
      onDoneRef.current?.();
    }
  }, [solved]);

  const persistGrid = useCallback(
    (next: NonogramGrid, nextSize: NonogramSize, nextSeedVal: number) => {
      if (isNonogramSolved(next, puzzle.rowClues, puzzle.colClues)) return;
      onSaveRef.current?.({
        seed: nextSeedVal,
        size: nextSize,
        grid: serializeNonogramGrid(next),
      });
    },
    [puzzle.rowClues, puzzle.colClues],
  );

  const startPuzzle = useCallback(
    (nextSz: NonogramSize, nextSd: number) => {
      didNotifyDoneRef.current = false;
      setSize(nextSz);
      setPuzzleSeed(normalizeSeed(nextSd));
      setGrid(createEmptyGrid(nextSz));
      setUndoStack([]);
      setCheckedMsg("");
      setShowErrors(false);
    },
    [],
  );

  const handleNewPuzzle = useCallback(() => {
    hapticTap();
    playTap();
    startPuzzle(size, nextSeed(puzzleSeed));
  }, [size, puzzleSeed, startPuzzle]);

  const handleSizeChange = useCallback(
    (nextSz: NonogramSize) => {
      if (nextSz === size) return;
      hapticTap();
      playTap();
      startPuzzle(nextSz, puzzleSeed);
    },
    [size, puzzleSeed, startPuzzle],
  );

  // Pointer drag state
  const dragActiveRef = useRef(false);
  const dragTargetRef = useRef<NonogramCell>(1);
  const strokeBeforeRef = useRef<NonogramGrid | null>(null);
  const gridRef = useRef(grid);
  gridRef.current = grid;

  const paintCell = useCallback(
    (r: number, c: number, targetVal: NonogramCell) => {
      setGrid((prev) => {
        if (prev[r]?.[c] === undefined || prev[r][c] === targetVal) return prev;
        const next = cloneNonogramGrid(prev);
        next[r][c] = targetVal;
        return next;
      });
      setShowErrors(false);
      setCheckedMsg("");
    },
    [],
  );

  const commitStroke = useCallback(() => {
    if (!dragActiveRef.current) return;
    dragActiveRef.current = false;
    const before = strokeBeforeRef.current;
    strokeBeforeRef.current = null;
    if (before && !gridsEqual(before, gridRef.current)) {
      setUndoStack((stack) => [...stack.slice(-49), before]);
      persistGrid(gridRef.current, size, puzzleSeed);
    }
  }, [persistGrid, size, puzzleSeed]);

  useEffect(() => {
    const onUp = () => commitStroke();
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [commitStroke]);

  const handleCellPointerDown = (
    e: PointerEvent<HTMLButtonElement>,
    r: number,
    c: number,
  ) => {
    if (solved) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    hapticTap();
    playTap();
    const current = grid[r][c];
    const target: NonogramCell =
      tool === "fill" ? (current === 1 ? 0 : 1) : current === "x" ? 0 : "x";
    dragActiveRef.current = true;
    dragTargetRef.current = target;
    strokeBeforeRef.current = cloneNonogramGrid(grid);
    paintCell(r, c, target);
  };

  const handleBoardPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current || solved) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!(el instanceof HTMLElement)) return;
    const cellBtn = el.closest<HTMLButtonElement>("[data-nono-rc]");
    if (!cellBtn) return;
    const rc = cellBtn.dataset.nonoRc;
    if (!rc) return;
    const [rStr, cStr] = rc.split(",");
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isInteger(r) && Number.isInteger(c)) {
      paintCell(r, c, dragTargetRef.current);
    }
  };

  const handleCellKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    r: number,
    c: number,
  ) => {
    if (solved) return;
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    hapticTap();
    playTap();
    const before = cloneNonogramGrid(grid);
    const current = grid[r][c];
    const target: NonogramCell =
      tool === "fill" ? (current === 1 ? 0 : 1) : current === "x" ? 0 : "x";
    const next = cloneNonogramGrid(grid);
    next[r][c] = target;
    setUndoStack((stack) => [...stack.slice(-49), before]);
    setGrid(next);
    setShowErrors(false);
    setCheckedMsg("");
    persistGrid(next, size, puzzleSeed);
  };

  const handleUndo = () => {
    if (solved || undoStack.length === 0) return;
    hapticTap();
    playTap();
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setGrid(prev);
    setShowErrors(false);
    setCheckedMsg("");
    persistGrid(prev, size, puzzleSeed);
  };

  const handleClear = () => {
    if (solved) return;
    const empty = createEmptyGrid(size);
    if (gridsEqual(grid, empty)) return;
    hapticTap();
    playTap();
    setUndoStack((stack) => [...stack.slice(-49), cloneNonogramGrid(grid)]);
    setGrid(empty);
    setShowErrors(false);
    setCheckedMsg("");
    persistGrid(empty, size, puzzleSeed);
  };

  const handleCheck = () => {
    hapticTap();
    if (solved) {
      playWin();
      setCheckedMsg("Puzzle solved!");
      return;
    }
    playTap();
    const badRows = rowSatisfied.filter((ok) => !ok).length;
    const badCols = colSatisfied.filter((ok) => !ok).length;
    setShowErrors(true);
    setCheckedMsg(
      `${badRows} ${badRows === 1 ? "row" : "rows"} and ${badCols} ${badCols === 1 ? "column" : "columns"} don't match clues yet.`,
    );
  };

  const menu = useMemo(
    () => ({
      title: "Nonogram",
      rulesText: NONOGRAM_RULES,
      printable: true,
      onNewGame: handleNewPuzzle,
    }),
    [handleNewPuzzle],
  );

  const hasAnyMark = useMemo(
    () => grid.some((row) => row.some((cell) => cell !== 0)),
    [grid],
  );

  const status = (
    <div className="nono-status-bar">
      <div className="nono-size-group" role="group" aria-label="Grid size">
        {SIZES.map((sz) => (
          <button
            key={sz}
            type="button"
            className="nono-size-pill"
            aria-pressed={size === sz}
            onClick={() => handleSizeChange(sz)}
          >
            {sz}×{sz}
          </button>
        ))}
      </div>
      <span className={`game-status-pill${solved ? " active" : ""}`}>
        {solved ? "Solved!" : `${filledCount}/${totalTarget} ■`}
      </span>
    </div>
  );

  const actions = (
    <>
      <button
        type="button"
        className={`alt nono-tool-btn${tool === "mark" ? " is-mark" : ""}`}
        aria-pressed={tool === "mark"}
        disabled={solved}
        onClick={() => {
          hapticTap();
          playTap();
          setTool((t) => (t === "fill" ? "mark" : "fill"));
        }}
      >
        {tool === "fill" ? "■ Fill" : "× Mark"}
      </button>
      <button
        type="button"
        className="alt"
        disabled={solved || undoStack.length === 0}
        onClick={handleUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className="alt"
        disabled={solved || !hasAnyMark}
        onClick={handleClear}
      >
        Clear
      </button>
      {solved ? (
        <button
          type="button"
          className="cta-primary"
          onClick={handleNewPuzzle}
        >
          New puzzle
        </button>
      ) : (
        <button type="button" className="cta-primary" onClick={handleCheck}>
          Check
        </button>
      )}
    </>
  );

  const majorStep = size === 10 ? 5 : size === 8 ? 4 : 0;

  return (
    <div className="nono-root">
      <GameFrame
        status={status}
        modeLabel={`#${puzzleSeed} · Solo`}
        actions={actions}
        menu={menu}
      >
        <div className="nono-stage">
          <div
            className="nono-board"
            data-size={size}
            style={{ "--nono-size": size } as CSSProperties}
            onPointerMove={handleBoardPointerMove}
            role="grid"
            aria-label={`${size} by ${size} Nonogram puzzle`}
          >
            {/* Top-left corner spacer */}
            <div className="nono-corner" aria-hidden="true">
              <span>{tool === "fill" ? "■" : "×"}</span>
            </div>

            {/* Column clues header */}
            {puzzle.colClues.map((clues, c) => {
              const ok = colSatisfied[c];
              const majorRight =
                majorStep > 0 && (c + 1) % majorStep === 0 && c + 1 < size;
              return (
                <div
                  key={`col-${c}`}
                  className={`nono-col-clue${ok ? " satisfied" : ""}${
                    showErrors && !ok ? " error" : ""
                  }${majorRight ? " major-right" : ""}`}
                  aria-label={`Column ${c + 1} clues: ${clues.join(", ")}`}
                >
                  {clues.map((n, idx) => (
                    <span key={idx}>{n}</span>
                  ))}
                </div>
              );
            })}

            {/* Rows: row clue + cells */}
            {puzzle.rowClues.map((clues, r) => {
              const ok = rowSatisfied[r];
              const majorBottom =
                majorStep > 0 && (r + 1) % majorStep === 0 && r + 1 < size;
              return (
                <div key={`row-wrap-${r}`} className="nono-row-contents">
                  <div
                    className={`nono-row-clue${ok ? " satisfied" : ""}${
                      showErrors && !ok ? " error" : ""
                    }${majorBottom ? " major-bottom" : ""}`}
                    aria-label={`Row ${r + 1} clues: ${clues.join(", ")}`}
                  >
                    {clues.map((n, idx) => (
                      <span key={idx}>{n}</span>
                    ))}
                  </div>
                  {grid[r].map((cell, c) => {
                    const majorRight =
                      majorStep > 0 && (c + 1) % majorStep === 0 && c + 1 < size;
                    const stateLabel =
                      cell === 1 ? "filled" : cell === "x" ? "marked X" : "empty";
                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        role="gridcell"
                        data-nono-rc={`${r},${c}`}
                        data-cell={cell}
                        className={`nono-cell${majorRight ? " major-right" : ""}${
                          majorBottom ? " major-bottom" : ""
                        }`}
                        aria-label={`Row ${r + 1} column ${c + 1}, ${stateLabel}`}
                        aria-pressed={cell === 1}
                        onPointerDown={(e) => handleCellPointerDown(e, r, c)}
                        onKeyDown={(e) => handleCellKeyDown(e, r, c)}
                      >
                        {cell === "x" ? "×" : ""}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <p
            className={`nono-feedback${solved ? " solved" : ""}${
              showErrors && !solved ? " error" : ""
            }`}
            role="status"
          >
            {checkedMsg ||
              (tool === "fill"
                ? "Tap or drag to fill squares. Switch to × Mark to rule out blanks."
                : "Tap or drag to mark × blanks. Switch to ■ Fill to shade squares.")}
          </p>
        </div>
      </GameFrame>
    </div>
  );
}
