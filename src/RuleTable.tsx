import { useState } from "react";
import { play as replay, rules } from "./engine/play";
import { playTap } from "./shell/sound";

const PEBBLE_PRESETS: { label: string; banks: number[] }[] = [
  { label: "Classic 1-2-3", banks: [1, 2, 3] },
  { label: "Strategy 1-3-5", banks: [1, 3, 5] },
  { label: "Deep 2-4-5", banks: [2, 4, 5] },
];

export function RuleTable({
  kind,
  log,
  play,
  local = false,
}: {
  kind: string;
  log: string;
  play?: (log: string) => void;
  local?: boolean;
}) {
  const [presetIdx, setPresetIdx] = useState(0);
  const [customBanks, setCustomBanks] = useState<number[]>(PEBBLE_PRESETS[0].banks);
  const [customTurn, setCustomTurn] = useState(0);
  const [hoverSpec, setHoverSpec] = useState<{ bank: number; take: number } | null>(null);

  const isCustomPebbles = rules[kind].bank && local && presetIdx > 0;
  const result = replay(kind, log);
  if (!("board" in result)) throw Error();

  const board = isCustomPebbles ? customBanks : result.board;
  const totals = result.totals;
  const turn = isCustomPebbles ? customTurn : result.turn;
  const done = isCustomPebbles ? customBanks.every((n) => n === 0) : result.done;
  const winner = isCustomPebbles
    ? done
      ? ((customTurn - 1) % 2) + 1
      : 0
    : result.winner;
  const activePlayer = turn % 2;

  const showPresets = rules[kind].bank && local && !log && customTurn === 0;

  return (
    <>
      <div className="game-status-strip">
        <p role="status" id={done ? "winner" : "status"}>
          {done
            ? winner
              ? `Player ${winner} wins`
              : "Draw"
            : `Player ${1 + activePlayer} to move`}
        </p>
        <span className="game-status-mode">
          {local ? "Pass & Play" : "By message"}
        </span>
      </div>
      <div className="game-play-area">
      {rules[kind].bank ? (
        <>
          {showPresets && (
            <div className="mode-preset-row" role="group" aria-label="Pebble bank preset">
              {PEBBLE_PRESETS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  className={presetIdx === idx ? "active" : "alt"}
                  onClick={() => {
                    setPresetIdx(idx);
                    setCustomBanks([...p.banks]);
                    setCustomTurn(0);
                    setHoverSpec(null);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <div className="players rule-players">
            <span
              className={!done && activePlayer === 0 ? "active" : ""}
              style={{ borderColor: "#f6bc48" }}
            >
              <b style={{ color: "#f6bc48" }}>◆ P1</b>
            </span>
            <span
              className={!done && activePlayer === 1 ? "active" : ""}
              style={{ borderColor: "#58c7d2" }}
            >
              <b style={{ color: "#58c7d2" }}>● P2</b>
            </span>
          </div>
          <div className="bank stones">
            {board.map((n, i) => (
              <div key={i} aria-label={`Bank ${i + 1}: ${n} stones`}>
                <small>Bank {i + 1}</small>
                <div className="basin">
                  {Array.from({ length: n }, (_, j) => (
                    <i
                      key={j}
                      className={
                        hoverSpec && hoverSpec.bank === i && j < hoverSpec.take
                          ? "take-preview"
                          : ""
                      }
                    />
                  ))}
                  {!n && "Empty"}
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="players rule-players">
            <span
              className={!done && activePlayer === 0 ? "active" : ""}
              style={{ borderColor: "#f6bc48" }}
            >
              <b style={{ color: "#f6bc48" }}>◆ P1</b> {totals[0]}
            </span>
            <span
              className={!done && activePlayer === 1 ? "active" : ""}
              style={{ borderColor: "#58c7d2" }}
            >
              <b style={{ color: "#58c7d2" }}>● P2</b> {totals[1]}
            </span>
          </div>
          <div className="bank market">
            {board.map((n, i) => {
              const choice = i === 0 ? 0 : i === board.length - 1 ? 1 : -1;
              return (
                <button
                  key={i}
                  id={choice < 0 ? undefined : "move" + choice}
                  disabled={!play || choice < 0}
                  aria-label={choice < 0 ? `Card ${n}` : result.options[choice]}
                  onClick={() => {
                    playTap();
                    play?.(log + choice);
                  }}
                >
                  <span>{n}</span>
                  <svg viewBox="0 0 48 86" aria-hidden="true">
                    {Array.from({ length: n }, (_, j) => (
                      <path
                        key={j}
                        transform={`translate(${n % 2 && j === n - 1 ? 24 : 14 + 20 * (j % 2)} ${12 + Math.floor(j / 2) * 20})`}
                        d="M0 -8L6 0 0 8 -6 0Z"
                      />
                    ))}
                  </svg>
                  {choice === 0 && (
                    <small className="edge-cue" aria-hidden="true">
                      ← Left
                    </small>
                  )}
                  {choice === 1 && (
                    <small className="edge-cue" aria-hidden="true">
                      Right →
                    </small>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
      {rules[kind].bank ? (
        isCustomPebbles ? (
          done ? (
            <button
              type="button"
              onClick={() => {
                setCustomBanks([...PEBBLE_PRESETS[presetIdx].banks]);
                setCustomTurn(0);
              }}
            >
              Play again
            </button>
          ) : (
            <div className="stone-actions">
              {board.map((size, bankIdx) =>
                Array.from({ length: size }, (_, k) => {
                  const take = k + 1;
                  return (
                    <button
                      key={`${bankIdx}-${take}`}
                      style={{ gridColumn: bankIdx + 1 }}
                      aria-label={`Bank ${bankIdx + 1} · take ${take}`}
                      onMouseEnter={() => setHoverSpec({ bank: bankIdx, take })}
                      onMouseLeave={() => setHoverSpec(null)}
                      onFocus={() => setHoverSpec({ bank: bankIdx, take })}
                      onBlur={() => setHoverSpec(null)}
                      onClick={() => {
                        playTap();
                        const next = [...customBanks];
                        next[bankIdx] -= take;
                        setCustomBanks(next);
                        setCustomTurn((t) => t + 1);
                        setHoverSpec(null);
                      }}
                    >
                      take {take}
                    </button>
                  );
                }),
              )}
            </div>
          )
        ) : (
          <div className="stone-actions">
            {result.options.map((text, i) => {
              if (!text) return null;
              const m = /Bank (\d+) · take (\d+)/i.exec(text);
              const spec = m
                ? { bank: Number(m[1]) - 1, take: Number(m[2]) }
                : null;
              return (
                <button
                  key={i}
                  style={{ gridColumn: i === 0 ? 1 : i < 3 ? 2 : 3 }}
                  aria-label={text}
                  id={"move" + i}
                  disabled={!play}
                  onMouseEnter={() => setHoverSpec(spec)}
                  onMouseLeave={() => setHoverSpec(null)}
                  onFocus={() => setHoverSpec(spec)}
                  onBlur={() => setHoverSpec(null)}
                  onClick={() => {
                    playTap();
                    play?.(log + i);
                  }}
                >
                  {text.split(" · ")[1]}
                </button>
              );
            })}
          </div>
        )
      ) : !done && play ? (
        <p>Tap either gold-edged card to claim its points.</p>
      ) : null}
      </div>
    </>
  );
}
