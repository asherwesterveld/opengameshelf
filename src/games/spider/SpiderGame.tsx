import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GameFrame from "../../components/GameFrame";
import { playTap, playWin } from "../../shell/sound";
import { hapticTap } from "../../shell/storage";
import {
  canMoveRun,
  cloneSpiderState,
  dealSpider,
  dealStock,
  deserializeSpider,
  findHint,
  formatRank,
  isMovableRun,
  isRedSuit,
  moveRun,
  normalizeSpiderSeed,
  serializeSpider,
  suitSymbol,
  type SpiderHint,
  type SpiderSave,
  type SpiderState,
  type SuitCount,
} from "./engine";
import "./spider.css";

export type SpiderGameProps = {
  seed?: number;
  saved?: SpiderSave;
  onSave?: (s: SpiderSave) => void;
  onDone?: () => void;
};

const SUIT_MODES: readonly SuitCount[] = [1, 2, 4];

const SPIDER_RULES =
  "Build descending same-suit runs from King down to Ace across 10 columns. Any card or same-suit run may move onto a card one rank higher (any suit) or into an empty column. Completed K–A same-suit runs are cleared automatically. Fill every empty column before dealing 10 cards from the stock. Clear all 8 runs to win.";

function nextSpiderSeed(current: number): number {
  return (current % 256) + 1;
}

export default function SpiderGame({
  seed: propSeed,
  saved,
  onSave,
  onDone,
}: SpiderGameProps) {
  const [state, setState] = useState<SpiderState>(() => {
    if (saved?.state) {
      const restored = deserializeSpider(saved.state);
      if (restored) return restored;
    }
    return dealSpider(normalizeSpiderSeed(saved?.seed ?? propSeed ?? 1), saved?.suits ?? 1);
  });
  const [undoStack, setUndoStack] = useState<SpiderState[]>([]);
  const [selection, setSelection] = useState<{ col: number; index: number } | null>(
    null,
  );
  const [hint, setHint] = useState<SpiderHint | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [isErrorMsg, setIsErrorMsg] = useState(false);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const didNotifyDoneRef = useRef(state.won);

  useEffect(() => {
    if (state.won && !didNotifyDoneRef.current) {
      didNotifyDoneRef.current = true;
      setStatusMsg(`All 8 runs cleared in ${state.moves} moves!`);
      setIsErrorMsg(false);
      playWin();
      onDoneRef.current?.();
    }
  }, [state.won, state.moves]);

  const persist = useCallback((next: SpiderState) => {
    if (next.won) return;
    onSaveRef.current?.({
      seed: next.seed,
      suits: next.suits,
      state: serializeSpider(next),
      moves: next.moves,
    });
  }, []);

  const startDeal = useCallback((nextSeed: number, nextSuits: SuitCount) => {
    didNotifyDoneRef.current = false;
    const fresh = dealSpider(nextSeed, nextSuits);
    setState(fresh);
    setUndoStack([]);
    setSelection(null);
    setHint(null);
    setStatusMsg("");
    setIsErrorMsg(false);
  }, []);

  const handleNewDeal = useCallback(() => {
    hapticTap();
    playTap();
    startDeal(nextSpiderSeed(state.seed), state.suits);
  }, [state.seed, state.suits, startDeal]);

  const handleSuitChange = (nextSuits: SuitCount) => {
    if (nextSuits === state.suits) return;
    hapticTap();
    playTap();
    startDeal(state.seed, nextSuits);
  };

  const commitMove = (fromCol: number, fromIndex: number, toCol: number) => {
    const res = moveRun(state, fromCol, fromIndex, toCol);
    if (!res.ok) {
      setStatusMsg(res.reason);
      setIsErrorMsg(true);
      return false;
    }
    const snap = cloneSpiderState(state);
    setUndoStack((stack) => [...stack.slice(-79), snap]);
    setState(res.next);
    setSelection(null);
    setHint(null);
    setIsErrorMsg(false);
    if (res.completedSuit && !res.next.won) {
      setStatusMsg(
        `Completed ${suitSymbol(res.completedSuit)} K–A run! (${res.next.completedRuns.length}/8)`,
      );
      playWin();
    } else if (!res.next.won) {
      setStatusMsg("");
      playTap();
    }
    persist(res.next);
    return true;
  };

  const handleCardTap = (col: number, index: number) => {
    if (state.won) return;
    const column = state.tableau[col];
    const tapped = column[index];
    if (!tapped || !tapped.faceUp) {
      hapticTap();
      setStatusMsg("Uncover face-down cards by moving cards above them.");
      setIsErrorMsg(false);
      return;
    }

    hapticTap();

    if (!selection) {
      if (isMovableRun(column, index)) {
        playTap();
        setSelection({ col, index });
        setHint(null);
        setStatusMsg("");
        setIsErrorMsg(false);
      } else {
        playTap();
        setStatusMsg("Only same-suit descending runs can move together.");
        setIsErrorMsg(true);
      }
      return;
    }

    if (selection.col === col && selection.index === index) {
      playTap();
      setSelection(null);
      setStatusMsg("");
      setIsErrorMsg(false);
      return;
    }

    if (selection.col !== col && canMoveRun(state, selection.col, selection.index, col)) {
      commitMove(selection.col, selection.index, col);
      return;
    }

    // Switch selection if the tapped card begins another movable run
    if (isMovableRun(column, index)) {
      playTap();
      setSelection({ col, index });
      setHint(null);
      setStatusMsg("");
      setIsErrorMsg(false);
      return;
    }

    const movingCard = state.tableau[selection.col]?.[selection.index];
    const needRank =
      movingCard && movingCard.rank < 13
        ? formatRank((movingCard.rank + 1) as typeof movingCard.rank)
        : "an empty column";
    playTap();
    setSelection(null);
    setStatusMsg(
      movingCard?.rank === 13
        ? "Kings can only move into an empty column."
        : `Place ${movingCard ? formatRank(movingCard.rank) : "card"} onto ${needRank} or an empty column.`,
    );
    setIsErrorMsg(true);
  };

  const handleEmptyColTap = (col: number) => {
    if (state.won || !selection) return;
    hapticTap();
    if (canMoveRun(state, selection.col, selection.index, col)) {
      commitMove(selection.col, selection.index, col);
    }
  };

  const handleDealStock = () => {
    if (state.won) {
      handleNewDeal();
      return;
    }
    hapticTap();
    const res = dealStock(state);
    if (!res.ok) {
      playTap();
      setStatusMsg(res.reason);
      setIsErrorMsg(true);
      return;
    }
    const snap = cloneSpiderState(state);
    setUndoStack((stack) => [...stack.slice(-79), snap]);
    setState(res.next);
    setSelection(null);
    setHint(null);
    setIsErrorMsg(false);
    if (res.completedSuits.length > 0 && !res.next.won) {
      setStatusMsg(
        `Completed ${res.completedSuits.map(suitSymbol).join(" ")} K–A run!`,
      );
      playWin();
    } else if (!res.next.won) {
      setStatusMsg(`Dealt 10 cards (${res.next.stock.length} stock left).`);
      playTap();
    }
    persist(res.next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || state.won) return;
    hapticTap();
    playTap();
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setState(prev);
    setSelection(null);
    setHint(null);
    setStatusMsg("Undid last move.");
    setIsErrorMsg(false);
    persist(prev);
  };

  const handleHint = () => {
    if (state.won) return;
    hapticTap();
    playTap();
    setSelection(null);
    const found = findHint(state);
    setHint(found);
    if (found) {
      setStatusMsg(found.description);
      setIsErrorMsg(false);
    } else {
      setStatusMsg("No productive moves or stock deals available. Try Undo or New deal.");
      setIsErrorMsg(true);
    }
  };

  const menu = useMemo(
    () => ({
      title: "Spider Solitaire",
      rulesText: SPIDER_RULES,
      printable: false,
      onNewGame: handleNewDeal,
    }),
    [handleNewDeal],
  );

  const status = (
    <div className="spider-status-bar">
      <div className="spider-suit-group" role="group" aria-label="Suit difficulty">
        {SUIT_MODES.map((m) => (
          <button
            key={m}
            type="button"
            className="spider-suit-pill"
            aria-pressed={state.suits === m}
            onClick={() => handleSuitChange(m)}
          >
            {m === 1 ? "1 Suit" : `${m} Suits`}
          </button>
        ))}
      </div>
      <span className={`game-status-pill${state.won ? " active" : ""}`}>
        Runs {state.completedRuns.length}/8 · {state.moves}m
      </span>
    </div>
  );

  const actions = (
    <>
      <button
        type="button"
        className="alt"
        disabled={undoStack.length === 0 || state.won}
        onClick={handleUndo}
      >
        Undo
      </button>
      <button
        type="button"
        className="alt"
        disabled={state.won}
        onClick={handleHint}
      >
        Hint
      </button>
      <button
        type="button"
        className={`cta-primary${hint?.type === "deal" ? " is-hint-deal" : ""}`}
        disabled={!state.won && state.stock.length === 0}
        onClick={handleDealStock}
      >
        {state.won ? "New deal" : `Deal Stock (${state.stock.length})`}
      </button>
    </>
  );

  return (
    <div className="spider-root">
      <GameFrame
        status={status}
        modeLabel={`#${state.seed} · Solo`}
        actions={actions}
        menu={menu}
      >
        <div className="spider-stage">
          <div className="spider-hud">
            <div className="spider-foundations" aria-label="Completed K to A runs">
              {Array.from({ length: 8 }, (_, idx) => {
                const doneSuit = state.completedRuns[idx];
                return (
                  <span
                    key={idx}
                    className={`spider-foundation-slot${doneSuit ? " filled" : ""}${
                      doneSuit && isRedSuit(doneSuit) ? " red" : ""
                    }`}
                    aria-label={
                      doneSuit
                        ? `Completed ${doneSuit} run`
                        : "Empty foundation slot"
                    }
                  >
                    {doneSuit ? `K${suitSymbol(doneSuit)}` : "·"}
                  </span>
                );
              })}
            </div>

            <button
              type="button"
              className={`spider-stock-btn${hint?.type === "deal" ? " is-hint" : ""}`}
              disabled={state.won || state.stock.length === 0}
              onClick={handleDealStock}
              aria-label={`Deal stock (${state.stock.length} piles remaining)`}
            >
              <span className="spider-stock-pips" aria-hidden="true">
                {state.stock.length}×10
              </span>
              <span className="spider-stock-label">Stock</span>
            </button>
          </div>

          <div
            className="spider-tableau"
            role="region"
            aria-label="Spider Solitaire 10-column tableau"
          >
            {state.tableau.map((col, colIdx) => {
              const isHintDst = hint?.type === "move" && hint.toCol === colIdx;
              const isValidDst =
                selection !== null &&
                selection.col !== colIdx &&
                canMoveRun(state, selection.col, selection.index, colIdx);

              return (
                <div
                  key={colIdx}
                  className={`spider-col${isHintDst ? " is-hint-dst" : ""}${
                    isValidDst ? " is-valid-dst" : ""
                  }`}
                  data-col={colIdx}
                >
                  {col.length === 0 ? (
                    <button
                      type="button"
                      className={`spider-empty-slot${
                        isValidDst || isHintDst ? " highlight" : ""
                      }`}
                      aria-label={`Empty column ${colIdx + 1}`}
                      onClick={() => handleEmptyColTap(colIdx)}
                    >
                      <span>K</span>
                    </button>
                  ) : (
                    col.map((card, cardIdx) => {
                      const isLast = cardIdx === col.length - 1;
                      const isSelected =
                        selection !== null &&
                        selection.col === colIdx &&
                        cardIdx >= selection.index;
                      const isHintSrc =
                        hint?.type === "move" &&
                        hint.fromCol === colIdx &&
                        cardIdx >= hint.fromIndex;
                      const movable = card.faceUp && isMovableRun(col, cardIdx);

                      if (!card.faceUp) {
                        return (
                          <div
                            key={cardIdx}
                            className="spider-card down"
                            aria-label={`Column ${colIdx + 1} face-down card`}
                          />
                        );
                      }

                      return (
                        <button
                          key={cardIdx}
                          type="button"
                          className={`spider-card up${isLast ? " top" : " stacked"}${
                            isRedSuit(card.suit) ? " red" : " black"
                          }${isSelected ? " is-selected" : ""}${
                            isHintSrc ? " is-hint-src" : ""
                          }${!movable && !isLast ? " locked" : ""}`}
                          aria-label={`Column ${colIdx + 1}, ${formatRank(card.rank)} of ${card.suit}`}
                          aria-pressed={isSelected}
                          onClick={() => handleCardTap(colIdx, cardIdx)}
                        >
                          <span className="spider-card-head">
                            <span className="spider-rank">{formatRank(card.rank)}</span>
                            <span className="spider-suit">{suitSymbol(card.suit)}</span>
                          </span>
                          {isLast && (
                            <span className="spider-card-center" aria-hidden="true">
                              {suitSymbol(card.suit)}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>

          <p
            className={`spider-banner${isErrorMsg ? " error" : ""}${
              state.won ? " won" : ""
            }`}
            role="status"
          >
            {statusMsg ||
              (selection
                ? "Tap a column one rank higher or an empty slot to move."
                : "Tap a face-up card or same-suit run to select it.")}
          </p>
        </div>
      </GameFrame>
    </div>
  );
}
