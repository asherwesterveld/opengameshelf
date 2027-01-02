import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GameFrame from "../../components/GameFrame";
import type { GameMenuConfig } from "../../shell/gameMenu";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import {
  NUMMATCH_COLS,
  addRow,
  clearPair,
  countRemainingDigits,
  findHint,
  generateNumMatch,
  isCleared,
  isStuck,
  isValidPair,
  restoreNumMatch,
  serializeNumMatch,
  undoNumMatch,
  type NumMatchCoord,
  type NumMatchPair,
  type NumMatchSave,
  type NumMatchState,
} from "./engine";
import "./nummatch.css";

export type NumMatchGameProps = {
  seed?: number;
  saved?: NumMatchSave;
  onSave?: (save: NumMatchSave) => void;
  onDone?: () => void;
};

const RULES_TEXT =
  "Cross out pairs of equal digits or digits summing to 10. Valid pairs must have no active digits between them along a row, column, diagonal, or across the end of a row to the next row. Empty rows collapse automatically. Use Add row up to 5 times to append remaining digits.";

function nextSeed(current: number): number {
  return (current % 256) + 1;
}

export default function NumMatchGame({
  seed = 1,
  saved,
  onSave,
  onDone,
}: NumMatchGameProps) {
  const [state, setState] = useState<NumMatchState>(() =>
    saved ? restoreNumMatch(saved) : generateNumMatch(seed),
  );
  const [selected, setSelected] = useState<NumMatchCoord | null>(null);
  const [hint, setHint] = useState<NumMatchPair | null>(null);
  const [notice, setNotice] = useState<string>("");
  const doneCalledRef = useRef(false);

  useEffect(() => {
    if (saved) {
      setState(restoreNumMatch(saved));
    } else {
      setState(generateNumMatch(seed));
    }
    setSelected(null);
    setHint(null);
    setNotice("");
    doneCalledRef.current = false;
  }, [seed, saved]);

  const cleared = isCleared(state);
  const stuck = isStuck(state);
  const remaining = countRemainingDigits(state);
  const currentHint = useMemo(() => findHint(state), [state]);
  const hasMoves = currentHint !== null;

  const commitState = useCallback(
    (next: NumMatchState) => {
      setState(next);
      if (isCleared(next)) {
        if (!doneCalledRef.current) {
          doneCalledRef.current = true;
          playWin();
          onDone?.();
        }
      } else {
        onSave?.(serializeNumMatch(next));
      }
    },
    [onDone, onSave],
  );

  const startNewPuzzle = useCallback(() => {
    hapticTap();
    playTap();
    const fresh = generateNumMatch(nextSeed(state.seed));
    doneCalledRef.current = false;
    setSelected(null);
    setHint(null);
    setNotice("");
    setState(fresh);
    onSave?.(serializeNumMatch(fresh));
  }, [onSave, state.seed]);

  const handleCellTap = (r: number, c: number) => {
    if (cleared || stuck) return;
    const val = state.rows[r]?.[c] ?? 0;
    if (val < 1 || val > 9) return;

    hapticTap();
    setHint(null);
    setNotice("");

    if (!selected) {
      playTap();
      setSelected({ r, c });
      return;
    }

    if (selected.r === r && selected.c === c) {
      playTap();
      setSelected(null);
      return;
    }

    if (isValidPair(state, selected, { r, c })) {
      const res = clearPair(state, selected, { r, c });
      setSelected(null);
      if (res.cleared) {
        if (!isCleared(res.state)) playTap();
        if (res.collapsedRows > 0) {
          setNotice(
            res.collapsedRows === 1
              ? "Row cleared!"
              : `${res.collapsedRows} rows cleared!`,
          );
        }
        commitState(res.state);
      }
    } else {
      playTap();
      setSelected({ r, c });
      setNotice("Not a match — switched selection.");
    }
  };

  const handleUndo = () => {
    if (state.history.length === 0 || cleared) return;
    hapticTap();
    playTap();
    const res = undoNumMatch(state);
    if (res.undone) {
      setSelected(null);
      setHint(null);
      setNotice("");
      commitState(res.state);
    }
  };

  const handleHint = () => {
    if (cleared) return;
    hapticTap();
    playTap();
    setSelected(null);
    if (currentHint) {
      setHint(currentHint);
      const [a, b] = currentHint;
      const va = state.rows[a.r][a.c];
      const vb = state.rows[b.r][b.c];
      setNotice(`Hint: ${va} and ${vb} can pair.`);
    } else if (state.addsLeft > 0) {
      setHint(null);
      setNotice("No pairs visible — tap Add row to deal more digits.");
    } else {
      setHint(null);
      setNotice("No moves left.");
    }
  };

  const handleAddRow = () => {
    if (cleared || state.addsLeft <= 0) return;
    hapticTap();
    playTap();
    const res = addRow(state);
    if (res.added) {
      setSelected(null);
      setHint(null);
      setNotice("Added remaining digits.");
      commitState(res.state);
    }
  };

  const menu = useMemo<GameMenuConfig>(
    () => ({
      title: "Number Match",
      rulesText: RULES_TEXT,
      printable: true,
      onNewGame: startNewPuzzle,
    }),
    [startNewPuzzle],
  );

  const status = (
    <div className="nm-status-pills">
      <span className="game-status-pill active">Score {state.score}</span>
      <span className="game-status-pill">{remaining} left</span>
      <span className="game-status-pill">Adds {state.addsLeft}</span>
    </div>
  );

  const actions = (
    <>
      <button
        type="button"
        className="alt"
        disabled={state.history.length === 0 || cleared}
        onClick={handleUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className="alt"
        disabled={cleared || (!hasMoves && state.addsLeft === 0)}
        onClick={handleHint}
      >
        Hint
      </button>
      {cleared || stuck ? (
        <button
          type="button"
          className="cta-primary"
          onClick={startNewPuzzle}
        >
          New puzzle
        </button>
      ) : (
        <button
          type="button"
          className="cta-primary"
          disabled={state.addsLeft <= 0}
          onClick={handleAddRow}
        >
          Add row ({state.addsLeft})
        </button>
      )}
    </>
  );

  return (
    <section className="nm-shell" aria-label="Number Match">
      <GameFrame
        className="nm-frame"
        status={status}
        modeLabel="Solo"
        actions={actions}
        menu={menu}
      >
        <div className="nm-stage">
          {cleared ? (
            <div className="nm-banner nm-win" role="status">
              <h3>Board cleared!</h3>
              <p>
                Puzzle #{state.seed} complete with score {state.score}.
              </p>
            </div>
          ) : stuck ? (
            <div className="nm-banner nm-stuck" role="status">
              <h3>No moves left</h3>
              <p>
                {remaining} digits remain and 0 row adds left. Start a new
                puzzle or undo.
              </p>
            </div>
          ) : (
            <p className="nm-tip" role="status">
              {notice ||
                (!hasMoves && state.addsLeft > 0
                  ? "No pairs left on the grid — use Add row."
                  : `Puzzle #${state.seed} · Match equal digits or pairs summing to 10.`)}
            </p>
          )}

          {!cleared && (
            <div className="nm-grid-scroll">
              <div
                className="nm-grid"
                role="grid"
                aria-label="Number Match grid"
              >
                {state.rows.map((row, r) =>
                  Array.from({ length: NUMMATCH_COLS }, (_, c) => {
                    const hasSlot = c < row.length;
                    const val = hasSlot ? row[c] : 0;
                    const active = val >= 1 && val <= 9;
                    const isSel = selected?.r === r && selected?.c === c;
                    const isHinted =
                      hint !== null &&
                      ((hint[0].r === r && hint[0].c === c) ||
                        (hint[1].r === r && hint[1].c === c));
                    const isPairTarget =
                      selected !== null &&
                      active &&
                      !(selected.r === r && selected.c === c) &&
                      isValidPair(state, selected, { r, c });

                    if (!hasSlot) {
                      return (
                        <span
                          key={`${r}-${c}`}
                          className="nm-cell nm-void"
                          aria-hidden="true"
                        />
                      );
                    }

                    if (!active) {
                      return (
                        <span
                          key={`${r}-${c}`}
                          className="nm-cell nm-cleared"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                      );
                    }

                    return (
                      <button
                        key={`${r}-${c}`}
                        type="button"
                        className={[
                          "nm-cell nm-digit",
                          isSel ? "nm-selected" : "",
                          isHinted ? "nm-hint" : "",
                          isPairTarget ? "nm-match-ready" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        aria-label={`Row ${r + 1} column ${c + 1}, digit ${val}`}
                        aria-pressed={isSel}
                        onClick={() => handleCellTap(r, c)}
                      >
                        {val}
                      </button>
                    );
                  }),
                )}
              </div>
            </div>
          )}
        </div>
      </GameFrame>
    </section>
  );
}
