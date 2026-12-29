import type React from 'react';
import type { MoveMode } from './GeneratorControls';
import { DIFFICULTY_META } from '../engine/catalog';
import type { DifficultyTier } from '../engine/types';

interface SingleControlsProps {
  moveMode: MoveMode;
  setMoveMode: (m: MoveMode) => void;
  exactMoves: number;
  setExactMoves: (n: number) => void;
  minMoves: number;
  setMinMoves: (n: number) => void;
  maxMoves: number;
  setMaxMoves: (n: number) => void;
}

const TIERS: Array<{ tier: DifficultyTier; shortLabel: string }> = [
  { tier: 'beginner', shortLabel: 'Beg' },
  { tier: 'intermediate', shortLabel: 'Interm' },
  { tier: 'advanced', shortLabel: 'Adv' },
  { tier: 'expert', shortLabel: 'Expert' },
  { tier: 'grandmaster', shortLabel: 'Master' },
];

export function SingleControls({
  moveMode,
  setMoveMode,
  exactMoves,
  setExactMoves,
  minMoves,
  setMinMoves,
  maxMoves,
  setMaxMoves,
}: SingleControlsProps) {
  const applyPreset = (tier: DifficultyTier) => {
    const meta = DIFFICULTY_META[tier];
    setMoveMode('range');
    setMinMoves(meta.minMoves);
    setMaxMoves(meta.maxMoves);
  };

  const stepExact = (delta: number) => {
    setExactMoves(Math.max(1, Math.min(51, exactMoves + delta)));
  };

  return (
    <section className="single-controls-card" aria-labelledby="play-controls-title">
      <h2 id="play-controls-title" className="rail-heading">Puzzle setup</h2>
      <div
        className="single-presets"
        role="group"
        aria-label="Difficulty presets"
      >
        {TIERS.map(({ tier, shortLabel }) => {
          const meta = DIFFICULTY_META[tier];
          const active =
            moveMode === 'range' &&
            minMoves === meta.minMoves &&
            maxMoves === meta.maxMoves;
          return (
            <button
              key={tier}
              type="button"
              className={`single-preset-pill ${active ? 'active' : ''}`}
              aria-pressed={active}
              style={{ '--preset-color': meta.color } as React.CSSProperties}
              onClick={() => applyPreset(tier)}
              title={`${meta.label} (${meta.minMoves}–${meta.maxMoves} moves)`}
            >
              <span
                className="preset-dot"
                style={{ background: meta.color }}
              />
              <span className="preset-full">
                {meta.label === 'GRAND MASTER'
                  ? 'Grand Master'
                  : meta.label[0] + meta.label.slice(1).toLowerCase()}
              </span>
              <span className="preset-short">{shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="single-move-row">
        <div className="segmented compact">
          <button
            type="button"
            className={moveMode === 'exact' ? 'active' : ''}
            aria-pressed={moveMode === 'exact'}
            onClick={() => setMoveMode('exact')}
          >
            Exact
          </button>
          <button
            type="button"
            className={moveMode === 'range' ? 'active' : ''}
            aria-pressed={moveMode === 'range'}
            onClick={() => setMoveMode('range')}
          >
            Range
          </button>
        </div>

        {moveMode === 'exact' ? (
          <div className="exact-stepper">
            <button
              type="button"
              className="stepper-btn"
              onClick={() => stepExact(-1)}
              disabled={exactMoves <= 1}
              aria-label="Decrease exact moves"
            >
              ▼
            </button>
            <input
              type="number"
              min={1}
              max={51}
              value={exactMoves}
              onChange={(e) =>
                setExactMoves(
                  Math.max(1, Math.min(51, Number(e.target.value) || 1))
                )
              }
              aria-label="Exact moves"
            />
            <button
              type="button"
              className="stepper-btn"
              onClick={() => stepExact(1)}
              disabled={exactMoves >= 51}
              aria-label="Increase exact moves"
            >
              ▲
            </button>
            <span className="range-unit">moves</span>
          </div>
        ) : (
          <div className="single-range-fields">
            <input
              type="number"
              min={1}
              max={51}
              value={minMoves}
              onChange={(e) => {
                const v = Math.max(
                  1,
                  Math.min(51, Number(e.target.value) || 1)
                );
                setMinMoves(v);
                if (v > maxMoves) setMaxMoves(v);
              }}
              aria-label="Minimum moves"
            />
            <span className="range-sep">–</span>
            <input
              type="number"
              min={1}
              max={51}
              value={maxMoves}
              onChange={(e) => {
                const v = Math.max(
                  1,
                  Math.min(51, Number(e.target.value) || 1)
                );
                setMaxMoves(v);
                if (v < minMoves) setMinMoves(v);
              }}
              aria-label="Maximum moves"
            />
            <span className="range-unit">moves</span>
          </div>
        )}
      </div>
    </section>
  );
}
