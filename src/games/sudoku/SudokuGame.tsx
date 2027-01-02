import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameFrame } from "../../components/GameFrame";
import type { GameMenuConfig } from "../../shell/gameMenu";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import {
  SUDOKU_CELLS,
  decodeValues,
  encodeValues,
  generateSudoku,
  getConflicts,
  getHint,
  getPeers,
  isSolved,
  normalizeSeed,
  prunePeerNotes,
  type SudokuDifficulty,
  type SudokuSave,
} from "./engine";
import "./sudoku.css";

export type SudokuGameProps = {
  seed?: number;
  saved?: SudokuSave;
  onSave?: (s: SudokuSave) => void;
  onDone?: () => void;
};

type Snapshot = {
  board: number[];
  notes: Record<string, number[]>;
  selected: number | null;
};

const DIFF_LABELS: { id: SudokuDifficulty; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Med" },
  { id: "hard", label: "Hard" },
];

export default function SudokuGame({
  seed: initialSeedProp,
  saved,
  onSave,
  onDone,
}: SudokuGameProps) {
  const initialSeed = normalizeSeed(saved?.seed ?? initialSeedProp ?? 1);
  const initialDiff: SudokuDifficulty = saved?.diff ?? "medium";

  const [seed, setSeed] = useState<number>(initialSeed);
  const [diff, setDiff] = useState<SudokuDifficulty>(initialDiff);

  const puzzleData = useMemo(() => generateSudoku(seed, diff), [seed, diff]);

  const [board, setBoard] = useState<number[]>(() =>
    saved
      ? decodeValues(saved.values, generateSudoku(initialSeed, initialDiff).puzzle)
      : puzzleData.puzzle.slice(),
  );
  const [notes, setNotes] = useState<Record<string, number[]>>(() =>
    saved?.notes ? { ...saved.notes } : {},
  );
  const [selected, setSelected] = useState<number | null>(() => {
    const idx = (saved
      ? decodeValues(saved.values, generateSudoku(initialSeed, initialDiff).puzzle)
      : puzzleData.puzzle
    ).findIndex((v) => v === 0);
    return idx >= 0 ? idx : 0;
  });
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [solved, setSolved] = useState(() =>
    isSolved(
      saved
        ? decodeValues(saved.values, generateSudoku(initialSeed, initialDiff).puzzle)
        : puzzleData.puzzle,
      puzzleData.solution,
    ),
  );

  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneNotifiedRef = useRef(solved);

  const persist = useCallback(
    (
      nextSeed: number,
      nextDiff: SudokuDifficulty,
      nextBoard: number[],
      nextNotes: Record<string, number[]>,
      nextSolved: boolean,
    ) => {
      if (nextSolved) return;
      onSaveRef.current?.({
        seed: nextSeed,
        diff: nextDiff,
        values: encodeValues(nextBoard),
        notes: nextNotes,
      });
    },
    [],
  );

  const startPuzzle = useCallback(
    (nextSeedRaw: number, nextDiff: SudokuDifficulty) => {
      const nextSeed = normalizeSeed(nextSeedRaw);
      const nextData = generateSudoku(nextSeed, nextDiff);
      const firstEmpty = nextData.puzzle.findIndex((v) => v === 0);
      setSeed(nextSeed);
      setDiff(nextDiff);
      setBoard(nextData.puzzle.slice());
      setNotes({});
      setSelected(firstEmpty >= 0 ? firstEmpty : 0);
      setMistakes(0);
      setUndoStack([]);
      setSolved(false);
      doneNotifiedRef.current = false;
      persist(nextSeed, nextDiff, nextData.puzzle, {}, false);
    },
    [persist],
  );

  const handleNewPuzzle = useCallback(() => {
    playTap();
    hapticTap();
    const nextSeed = (seed % 256) + 1;
    startPuzzle(nextSeed, diff);
  }, [seed, diff, startPuzzle]);

  const handleChangeDiff = useCallback(
    (nextDiff: SudokuDifficulty) => {
      if (nextDiff === diff) return;
      playTap();
      hapticTap();
      startPuzzle(seed, nextDiff);
    },
    [diff, seed, startPuzzle],
  );

  const placeDigit = useCallback(
    (digit: number) => {
      if (solved || selected === null) return;
      if (puzzleData.puzzle[selected] !== 0) return;

      playTap();
      hapticTap();

      if (notesMode) {
        if (board[selected] !== 0) return;
        const key = String(selected);
        const current = notes[key] ?? [];
        const exists = current.includes(digit);
        const updated = exists
          ? current.filter((d) => d !== digit)
          : [...current, digit].sort((a, b) => a - b);
        const nextNotes = { ...notes };
        if (updated.length > 0) nextNotes[key] = updated;
        else delete nextNotes[key];

        setUndoStack((prev) => [
          ...prev.slice(-49),
          { board: board.slice(), notes, selected },
        ]);
        setNotes(nextNotes);
        persist(seed, diff, board, nextNotes, false);
        return;
      }

      if (board[selected] === digit) return;

      setUndoStack((prev) => [
        ...prev.slice(-49),
        { board: board.slice(), notes, selected },
      ]);

      const nextBoard = board.slice();
      nextBoard[selected] = digit;

      const isWrong = digit !== puzzleData.solution[selected];
      if (isWrong) {
        setMistakes((m) => m + 1);
      }

      const nextNotes = isWrong
        ? (() => {
            const copy = { ...notes };
            delete copy[String(selected)];
            return copy;
          })()
        : prunePeerNotes(notes, selected, digit);

      const nowSolved = isSolved(nextBoard, puzzleData.solution);
      setBoard(nextBoard);
      setNotes(nextNotes);
      setSolved(nowSolved);

      if (nowSolved) {
        playWin();
        if (!doneNotifiedRef.current) {
          doneNotifiedRef.current = true;
          onDoneRef.current?.();
        }
      } else {
        persist(seed, diff, nextBoard, nextNotes, false);
      }
    },
    [
      solved,
      selected,
      puzzleData,
      notesMode,
      board,
      notes,
      seed,
      diff,
      persist,
    ],
  );

  const handleErase = useCallback(() => {
    if (solved || selected === null) return;
    if (puzzleData.puzzle[selected] !== 0) return;
    const key = String(selected);
    const hasVal = board[selected] !== 0;
    const hasNotes = (notes[key]?.length ?? 0) > 0;
    if (!hasVal && !hasNotes) return;

    playTap();
    hapticTap();
    setUndoStack((prev) => [
      ...prev.slice(-49),
      { board: board.slice(), notes, selected },
    ]);

    const nextBoard = board.slice();
    nextBoard[selected] = 0;
    const nextNotes = { ...notes };
    delete nextNotes[key];

    setBoard(nextBoard);
    setNotes(nextNotes);
    persist(seed, diff, nextBoard, nextNotes, false);
  }, [solved, selected, puzzleData, board, notes, seed, diff, persist]);

  const handleUndo = useCallback(() => {
    if (solved || undoStack.length === 0) return;
    playTap();
    hapticTap();
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setBoard(prev.board);
    setNotes(prev.notes);
    if (prev.selected !== null) setSelected(prev.selected);
    persist(seed, diff, prev.board, prev.notes, false);
  }, [solved, undoStack, seed, diff, persist]);

  const handleHint = useCallback(() => {
    if (solved) return;
    const hint = getHint(board, puzzleData.solution);
    if (!hint) return;

    playTap();
    hapticTap();
    setUndoStack((prev) => [
      ...prev.slice(-49),
      { board: board.slice(), notes, selected },
    ]);

    const nextBoard = board.slice();
    nextBoard[hint.index] = hint.value;
    const nextNotes = prunePeerNotes(notes, hint.index, hint.value);
    const nowSolved = isSolved(nextBoard, puzzleData.solution);

    setSelected(hint.index);
    setBoard(nextBoard);
    setNotes(nextNotes);
    setSolved(nowSolved);

    if (nowSolved) {
      playWin();
      if (!doneNotifiedRef.current) {
        doneNotifiedRef.current = true;
        onDoneRef.current?.();
      }
    } else {
      persist(seed, diff, nextBoard, nextNotes, false);
    }
  }, [solved, board, puzzleData, notes, selected, seed, diff, persist]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (e.key >= "1" && e.key <= "9") {
        e.preventDefault();
        placeDigit(Number(e.key));
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        e.preventDefault();
        handleErase();
        return;
      }
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setNotesMode((m) => !m);
        return;
      }
      if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        selected !== null &&
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight")
      ) {
        e.preventDefault();
        const r = Math.floor(selected / 9);
        const c = selected % 9;
        const nr =
          e.key === "ArrowUp"
            ? (r + 8) % 9
            : e.key === "ArrowDown"
              ? (r + 1) % 9
              : r;
        const nc =
          e.key === "ArrowLeft"
            ? (c + 8) % 9
            : e.key === "ArrowRight"
              ? (c + 1) % 9
              : c;
        setSelected(nr * 9 + nc);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [placeDigit, handleErase, handleUndo, selected]);

  const conflicts = useMemo(() => getConflicts(board), [board]);
  const peerSet = useMemo(
    () => (selected !== null ? new Set(getPeers(selected)) : new Set<number>()),
    [selected],
  );
  const selectedVal = selected !== null ? board[selected] : 0;

  const filledCount = useMemo(
    () => board.reduce((acc, v) => (v >= 1 && v <= 9 ? acc + 1 : acc), 0),
    [board],
  );

  const digitCompleted = useMemo(() => {
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < SUDOKU_CELLS; i++) {
      const v = board[i];
      if (v >= 1 && v <= 9 && v === puzzleData.solution[i]) {
        counts[v]++;
      }
    }
    return counts.map((c) => c === 9);
  }, [board, puzzleData.solution]);

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Sudoku",
      rulesText:
        "Fill every row, column, and 3×3 box with the digits 1 through 9 without repeats. Toggle Notes to jot candidate digits inside open cells.",
      printable: true,
      onNewGame: handleNewPuzzle,
    }),
    [handleNewPuzzle],
  );

  const statusNode = (
    <div className="sudoku-status-bar">
      <div
        className="sudoku-diff-group"
        role="group"
        aria-label="Difficulty"
      >
        {DIFF_LABELS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={`sudoku-diff-btn${diff === id ? " is-active" : ""}`}
            aria-pressed={diff === id}
            onClick={() => handleChangeDiff(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="game-status-pill sudoku-progress-pill">
        <span>
          <strong>{filledCount}</strong>/81
        </span>
        <span className="sudoku-pill-sep" aria-hidden="true">
          ·
        </span>
        <span className={mistakes > 0 ? "sudoku-mistakes-warn" : undefined}>
          Mistakes: <strong>{mistakes}</strong>
        </span>
      </div>
    </div>
  );

  const canErase =
    !solved &&
    selected !== null &&
    puzzleData.puzzle[selected] === 0 &&
    (board[selected] !== 0 || (notes[String(selected)]?.length ?? 0) > 0);

  const actionBar = solved ? (
    <button
      type="button"
      className="cta-primary"
      onClick={handleNewPuzzle}
    >
      New puzzle
    </button>
  ) : (
    <>
      <button
        type="button"
        className={`alt sudoku-notes-btn${notesMode ? " is-on" : ""}`}
        aria-pressed={notesMode}
        onClick={() => {
          playTap();
          hapticTap();
          setNotesMode((m) => !m);
        }}
      >
        Notes{notesMode ? " · On" : ""}
      </button>
      <button
        type="button"
        className="alt"
        disabled={!canErase}
        onClick={handleErase}
      >
        Erase
      </button>
      <button
        type="button"
        className="alt"
        disabled={undoStack.length === 0}
        onClick={handleUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className="cta-primary"
        onClick={handleHint}
      >
        Hint
      </button>
    </>
  );

  return (
    <GameFrame
      className="sudoku-frame"
      status={statusNode}
      modeLabel={`#${seed}`}
      menu={menu}
      actions={actionBar}
    >
      {solved && (
        <div className="sudoku-solved-banner" role="status">
          <h3>Puzzle solved</h3>
          <p>
            Seed #{seed} ({diff}) completed with {mistakes}{" "}
            {mistakes === 1 ? "mistake" : "mistakes"}.
          </p>
        </div>
      )}

      <div className="sudoku-board-stage">
        <div
          className="sudoku-grid"
          role="grid"
          aria-label="9 by 9 Sudoku board"
        >
          {board.map((val, idx) => {
            const r = Math.floor(idx / 9);
            const c = idx % 9;
            const isGiven = puzzleData.puzzle[idx] !== 0;
            const isSelected = selected === idx;
            const isPeer = !isSelected && peerSet.has(idx);
            const isSameDigit =
              !isSelected &&
              selectedVal !== 0 &&
              val === selectedVal;
            const isWrong =
              !isGiven && val !== 0 && val !== puzzleData.solution[idx];
            const isConflict = conflicts.has(idx) || isWrong;
            const cellNotes = val === 0 ? notes[String(idx)] ?? [] : [];

            const classes = [
              "sudoku-cell",
              isGiven ? "is-given" : "is-user",
              isSelected ? "is-selected" : "",
              isPeer ? "is-peer" : "",
              isSameDigit ? "is-same" : "",
              isConflict ? "is-conflict" : "",
              c === 2 || c === 5 ? "box-right" : "",
              r === 2 || r === 5 ? "box-bottom" : "",
            ]
              .filter(Boolean)
              .join(" ");

            const label = val !== 0
              ? `Row ${r + 1}, Column ${c + 1}, ${val}${isGiven ? ", given" : isConflict ? ", conflict" : ""}`
              : cellNotes.length > 0
                ? `Row ${r + 1}, Column ${c + 1}, notes ${cellNotes.join(" ")}`
                : `Row ${r + 1}, Column ${c + 1}, empty`;

            return (
              <button
                key={idx}
                type="button"
                role="gridcell"
                className={classes}
                aria-label={label}
                aria-selected={isSelected}
                onClick={() => {
                  playTap();
                  setSelected(idx);
                }}
              >
                {val !== 0 ? (
                  <span className="sudoku-val">{val}</span>
                ) : cellNotes.length > 0 ? (
                  <span className="sudoku-notes-grid" aria-hidden="true">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                      <span
                        key={d}
                        className={cellNotes.includes(d) ? "on" : undefined}
                      >
                        {cellNotes.includes(d) ? d : ""}
                      </span>
                    ))}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sudoku-keypad" role="group" aria-label="Number keypad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
          const done = digitCompleted[d];
          return (
            <button
              key={d}
              type="button"
              className={`sudoku-key${done ? " is-complete" : ""}`}
              disabled={solved}
              aria-label={`Enter ${d}${done ? " (all placed)" : ""}`}
              onClick={() => placeDigit(d)}
            >
              {d}
            </button>
          );
        })}
      </div>
    </GameFrame>
  );
}
