import {parked,restore,slot} from '../parking';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { DIFFICULTY_META, HERO_ID, applyMove } from '../engine/catalog';
import type { SolveRecord } from '../engine/progress';
import { solveBoard } from '../engine/solver';
import type { Board, PuzzleCard, VehicleId } from '../engine/types';
import { QrCodeSvg } from './QrCodeSvg';
import { BoardSvg } from './RushHourCard';

const QrScannerModal = lazy(() =>
  import('./QrScannerModal').then((m) => ({ default: m.QrScannerModal }))
);
const ShareCardModal = lazy(() =>
  import('./ShareCardModal').then((m) => ({ default: m.ShareCardModal }))
);

interface SingleCardModeProps {
  embedded?: boolean;
  card: PuzzleCard | null;
  shareUrl: string;
  isGenerating: boolean;
  onGenerateOne: () => void;
  onCancel: () => void;
  onOpenSolution: (card: PuzzleCard) => void;
  onLookupCode: (code: string) => string | null;
  onCardSolved: (card: PuzzleCard, playerMoves: number, isCleanOptimal: boolean) => void;
  previousSolve: SolveRecord | null;
}

export const SingleCardMode: React.FC<SingleCardModeProps> = ({
  embedded = false,
  card,
  shareUrl,
  isGenerating,
  onGenerateOne,
  onCancel,
  onOpenSolution,
  onLookupCode,
  onCardSolved,
  previousSolve,
}) => {
  const [playBoard, setPlayBoard] = useState<Board | null>(null);
  const [slides, setSlides] = useState('');
  const playerMoves = slides.length / 2;
  const [hintsUsed, setHintsUsed] = useState(0);
  const [viewedSolution, setViewedSolution] = useState(false);
  const [highlightedId, setHighlightedId] = useState<VehicleId | undefined>(
    undefined
  );
  const [lastCardId, setLastCardId] = useState<string | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [solvedCopied, setSolvedCopied] = useState(false);
  const [prevSharedCopied, setPrevSharedCopied] = useState(false);
  const [solvedDismissed, setSolvedDismissed] = useState(false);
  const recordedSolveForRef = useRef<string | null>(null);

  if (card && card.id !== lastCardId) {
    setLastCardId(card.id);
    const saved = restore(card.board, card.code, parked());
    setPlayBoard(saved?.board ?? card.board);
    setSlides(saved?.log ?? '');
    setHintsUsed(saved?.hints ?? 0);
    setViewedSolution(saved?.peek ?? false);
    setHighlightedId(undefined);
    setSolvedCopied(false);
    setPrevSharedCopied(false);
    setSolvedDismissed(false);
    recordedSolveForRef.current = null;
  }

  const displayedBoard = playBoard ?? card?.board ?? null;
  const heroCar = displayedBoard?.vehicles.find((v) => v.id === HERO_ID);
  const isSolved = heroCar?.col === 4;
  const usedAssistance = hintsUsed > 0 || viewedSolution;
  const isOptimalSolve = Boolean(card && isSolved && playerMoves === card.moveCount);
  const isCleanOptimal = Boolean(isOptimalSolve && !usedAssistance);

  // Keep the original code for sharing. Replay only verified slides on this device.
  useEffect(() => {
    if (!card || card.id !== lastCardId) return;
    try {
      if (isSolved || (!slides && !viewedSolution) || slides.length > 4096) {
        if (parked()?.code === card.code) localStorage.removeItem(slot);
      } else {
        localStorage.setItem(slot, JSON.stringify({code:card.code, log:slides, hints:hintsUsed, peek:viewedSolution}));
      }
    } catch { /* private browsing should not prevent play */ }
  }, [card, lastCardId, slides, hintsUsed, viewedSolution, isSolved]);

  // Strict tracking: only unassisted solves (0 hints, no solution peek) count toward progress
  useEffect(() => {
    if (!card || !isSolved || isGenerating || usedAssistance) return;
    const solveKey = `${card.id}:${playerMoves}`;
    if (recordedSolveForRef.current === solveKey) return;
    recordedSolveForRef.current = solveKey;
    onCardSolved(card, playerMoves, isCleanOptimal);
  }, [card, isSolved, isGenerating, usedAssistance, playerMoves, isCleanOptimal, onCardSolved]);

  const diff = card ? DIFFICULTY_META[card.difficulty] : null;

  const handleResetBoard = () => {
    if (!card) return;
    setPlayBoard(card.board);
    setSlides('');
    setHintsUsed(0);
    setViewedSolution(false);
    setHighlightedId(undefined);
    setSolvedDismissed(false);
  };

  const handleVehicleSlide = (vehicleId: VehicleId, newPos: number) => {
    if (!displayedBoard || isSolved) return;
    const nextBoard: Board = {
      vehicles: displayedBoard.vehicles.map((v) => {
        if (v.id !== vehicleId) return v;
        return v.orientation === 'H'
          ? { ...v, col: newPos }
          : { ...v, row: newPos };
      }),
    };
    setPlayBoard(nextBoard);
    setSlides(log => log + vehicleId + newPos);
    setHighlightedId(undefined);
  };

  const handleHint = () => {
    if (!card || !displayedBoard || isSolved) return;
    const nextMove =
      playerMoves === 0 ? card.moves[0] : solveBoard(displayedBoard).moves[0];
    if (!nextMove) return;

    const next = applyMove(displayedBoard, nextMove);
    const car = next.vehicles.find(v => v.id === nextMove.vehicleId)!;
    setPlayBoard(next);
    setSlides(log => log + car.id + (car.orientation === 'H' ? car.col : car.row));
    setHintsUsed((h) => h + 1);
    setHighlightedId(nextMove.vehicleId);
  };

  const handleOpenSolutionClick = () => {
    if (!card) return;
    setViewedSolution(true);
    onOpenSolution(card);
  };

  const getSolvedScreenNote = (): string | null => {
    if (viewedSolution && hintsUsed > 0) {
      return `👀 Peeked at solution · 💡 ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'} used`;
    }
    if (viewedSolution) {
      return `👀 Peeked at the solution first`;
    }
    if (hintsUsed > 0) {
      return `💡 Used ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}`;
    }
    return null;
  };

  const getSneakyRemark = (): string | null => {
    if (viewedSolution && hintsUsed > 0) {
      return `don't worry, I cheated and looked at the solution first (and used ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'}) 👀`;
    }
    if (viewedSolution) {
      return `don't worry, I cheated and looked at the solution first 👀`;
    }
    if (hintsUsed > 0) {
      return `and don't tell anybody I used ${hintsUsed} hint${hintsUsed === 1 ? '' : 's'} 🤫`;
    }
    return null;
  };

  const copyFallback = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setSolvedCopied(true);
        window.setTimeout(() => setSolvedCopied(false), 1800);
        return;
      }
    } catch {
      // Fall through to execCommand fallback for iOS / HTTP contexts
    }
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    el.setSelectionRange(0, text.length);
    document.execCommand('copy');
    document.body.removeChild(el);
    setSolvedCopied(true);
    window.setTimeout(() => setSolvedCopied(false), 1800);
  };

  const handleSharePreviousResult = async () => {
    if (!card || !diff || !previousSolve) return;
    const starText = previousSolve.optimal ? ' (★ Optimal!)' : ` (optimal: ${card.moveCount})`;
    const shareText = `I already solved this ${diff.label} Car Jam puzzle in ${previousSolve.bestMoves} moves${starText} — try to beat it:`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Car Jam (${card.moveCount} Moves)`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
      } else {
        throw new Error('no clipboard');
      }
    } catch {
      const el = document.createElement('textarea');
      el.value = `${shareText} ${shareUrl}`;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      el.setSelectionRange(0, el.value.length);
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setPrevSharedCopied(true);
    window.setTimeout(() => setPrevSharedCopied(false), 1800);
  };

  const handleSolvedShare = async () => {
    if (!card || !diff) return;
    const remark = getSneakyRemark();
    const shareText = remark
      ? `I solved this ${diff.label} Car Jam puzzle in ${playerMoves} moves (optimal: ${card.moveCount}) — ${remark}. Try to beat it:`
      : `I solved this ${diff.label} Car Jam puzzle in ${playerMoves} moves (optimal: ${card.moveCount})! Try to beat it:`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Car Jam (${card.moveCount} Moves)`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        // Only stop silently if the user deliberately cancelled the share sheet
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    await copyFallback(`${shareText} ${shareUrl}`);
  };

  const RootTag = embedded ? 'div' : 'main';

  return (
    <RootTag className="single-mode no-print">
      <div className="single-container">
        <header className="play-intro">
          <p className="workbench-kicker">Solo logic puzzle · 6 × 6</p>
          <h2>Clear the traffic</h2>
          <p>Slide the red car through the exit.</p>
        </header>
        {/* Card Difficulty & Move Counter Banner */}
        <section
          className="single-card-banner"
          style={{ '--tier-accent': diff?.color ?? 'var(--primary)' } as React.CSSProperties}
        >
          {card && diff ? (
            <>
              <div className="single-banner-left">
                <span className="single-tier-label">{diff.label}</span>
                <span className="single-pieces-tag">
                  {card.board.vehicles.length} pcs
                </span>
              </div>
              <div className="single-moves-badge">
                {`${playerMoves} / ${card.moveCount} MOVES`}
              </div>
            </>
          ) : (
            <span className="single-tier-label">CAR JAM</span>
          )}
        </section>

        {/* Play field */}
        <section className="single-board-area">
          {previousSolve && !isSolved && !isGenerating && (
            <div className="prev-solve-pill">
              <span>
                {previousSolve.optimal
                  ? `✓ Solved in ${previousSolve.bestMoves} mv ★`
                  : `✓ Best: ${previousSolve.bestMoves} / ${previousSolve.moves} mv`}
              </span>
              <button
                type="button"
                className="prev-solve-share-btn"
                onClick={handleSharePreviousResult}
              >
                {prevSharedCopied ? '✓ Copied' : 'Share Result'}
              </button>
            </div>
          )}

          {isGenerating && (
            <div className="single-loading-overlay">
              <span>Generating live puzzle…</span>
            </div>
          )}

          {card && displayedBoard ? (
            <BoardSvg
              board={displayedBoard}
              showLetters={false}
              highlightedVehicleId={highlightedId}
              interactive={!isGenerating && !isSolved}
              onVehicleSlide={handleVehicleSlide}
              className="single-board-svg"
            />
          ) : (
            <div className="single-placeholder">
              <p>
                {isGenerating
                  ? 'Generating your Car Jam board…'
                  : 'Tap New Game to generate a puzzle.'}
              </p>
            </div>
          )}
        </section>

        {/* Play actions and puzzle sharing */}
        <section className="single-bottom-panel">
          <div className="single-action-bar">
            <button
              type="button"
              className="btn btn-secondary action-icon-btn"
              onClick={handleResetBoard}
              disabled={!card || isGenerating || playerMoves === 0}
              title="Reset board"
              aria-label="Reset board"
            >
              ↺
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleHint}
              disabled={!card || isGenerating || isSolved}
              aria-label="💡 Hint"
            >
              Hint
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleOpenSolutionClick}
              disabled={!card || isGenerating}
            >
              ▶ Solution
            </button>
            {isGenerating ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={onCancel}
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGenerateOne}
              >
                New Game
              </button>
            )}
          </div>

          {card && (
            <div className="single-card-meta">
              <code>{card.code}</code>
              <div className="single-meta-actions">
                <button
                  type="button"
                  className="link-btn-muted"
                  onClick={() => setShowShare(true)}
                >
                  Share / QR
                </button>
                <span className="meta-dot">·</span>
                <button
                  type="button"
                  className="link-btn-muted"
                  onClick={() => setShowScanner(true)}
                >
                  Load Code
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {card && isSolved && !isGenerating && !solvedDismissed && (
        <div
          className="modal-backdrop no-print"
          onClick={() => setSolvedDismissed(true)}
          role="dialog"
          aria-modal="true"
          aria-label="Puzzle solved"
        >
          <div
            className={`solved-card ${usedAssistance ? 'assisted' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="solved-header">
              <span className="solved-emoji">
                {usedAssistance ? '💡' : '🎉'}
              </span>
              <div>
                <h3>
                  {usedAssistance ? 'Completed' : 'Solved'} in {playerMoves} move
                  {playerMoves === 1 ? '' : 's'}!
                </h3>
                <p className="solved-sub">
                  Optimal: {card.moveCount} moves
                  {isCleanOptimal && (
                    <span className="solved-optimal-pill">★ Optimal!</span>
                  )}
                </p>
              </div>
            </div>

            {usedAssistance && (
              <div className="solved-assist-banner">
                <strong>{getSolvedScreenNote()}</strong>
                <span>Not counted toward progress — tap Replay to solve unassisted</span>
              </div>
            )}

            {shareUrl && (
              <div className="solved-qr-section">
                <div className="solved-qr-frame">
                  <QrCodeSvg value={shareUrl} className="solved-qr-svg" />
                </div>
                <span className="solved-qr-caption">
                  Challenge a friend — scan to try this board!
                </span>
              </div>
            )}

            <div className="solved-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleResetBoard}
              >
                ↺ Replay
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleSolvedShare}
              >
                {solvedCopied ? '✓ Copied' : 'Share'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onGenerateOne}
              >
                New Game
              </button>
            </div>
          </div>
        </div>
      )}

      {showScanner && (
        <Suspense fallback={null}>
          <QrScannerModal
            onDecoded={(raw) => onLookupCode(raw)}
            onClose={() => setShowScanner(false)}
          />
        </Suspense>
      )}

      {showShare && card && (
        <Suspense fallback={null}>
          <ShareCardModal
            card={card}
            shareUrl={shareUrl}
            onClose={() => setShowShare(false)}
          />
        </Suspense>
      )}
    </RootTag>
  );
};