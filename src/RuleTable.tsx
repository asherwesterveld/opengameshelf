import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { play as replay, rules } from "./engine/play";
import { playTap } from "./shell/sound";
import { GameFrame } from "./components/GameFrame";
import { getGameMenu, registerGameMenu } from "./shell/gameMenu";
import { pickEdgesAction, pickPebblesAction, pickPebblesMove } from "./shelf/ai";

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
  vsAi = false,
  mode,
}: {
  kind: string;
  log: string;
  play?: (log: string) => void;
  local?: boolean;
  vsAi?: boolean;
  mode?: "local" | "solo";
}) {
  const aiMode = Boolean(vsAi || mode === "solo");
  const effectiveLocal = local || aiMode;
  const [presetIdx, setPresetIdx] = useState(0);
  const [customBanks, setCustomBanks] = useState<number[]>(PEBBLE_PRESETS[0].banks);
  const [customTurn, setCustomTurn] = useState(0);
  const [hoverSpec, setHoverSpec] = useState<{ bank: number; take: number } | null>(null);
  const rematchHostRef = useRef<HTMLDivElement>(null);
  const playRef = useRef(play);
  playRef.current = play;

  const isBank = Boolean(rules[kind].bank);
  const isCustomPebbles = isBank && effectiveLocal && presetIdx > 0;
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
  const isBotTurn = aiMode && !done && activePlayer === 1;
  const canHumanAct = Boolean(play) && !isBotTurn;

  const showPresets = isBank && effectiveLocal && !log && customTurn === 0;

  useEffect(() => {
    const current = getGameMenu();
    registerGameMenu({
      ...current,
      rulesText: rules[kind].description,
    });
  }, [kind]);

  useEffect(() => {
    if (!isBotTurn) return;
    if (!isCustomPebbles && !playRef.current) return;
    const timer = window.setTimeout(() => {
      if (isCustomPebbles) {
        const { bank, take } = pickPebblesMove(customBanks);
        playTap();
        const next = [...customBanks];
        next[bank] -= take;
        setCustomBanks(next);
        setCustomTurn((t) => t + 1);
        setHoverSpec(null);
      } else if (isBank) {
        const action = pickPebblesAction(log);
        playTap();
        playRef.current?.(log + action);
      } else {
        const action = pickEdgesAction(log);
        playTap();
        playRef.current?.(log + action);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [isBotTurn, isCustomPebbles, isBank, log, customBanks]);

  useLayoutEffect(() => {
    if (!done || !effectiveLocal || isCustomPebbles) return;
    const host = rematchHostRef.current;
    const btn = document.getElementById("rematch");
    if (!host || !btn || !btn.parentElement || host.contains(btn)) return;
    const parent = btn.parentElement;
    const next = btn.nextSibling;
    host.append(btn);
    return () => {
      if (parent.isConnected) {
        parent.insertBefore(btn, next && next.parentNode === parent ? next : null);
      }
    };
  }, [done, effectiveLocal, isCustomPebbles]);

  const p1Label = aiMode ? "You" : "P1";
  const p2Label = aiMode ? "Bot" : "P2";
  const modeLabel = aiMode ? "Solo · vs Bot" : local ? "Pass & play" : "By message";

  const statusNode = (
    <span
      role="status"
      id={done ? "winner" : "status"}
      className={`game-status-pill${done || play ? " active" : ""}`}
    >
      {done
        ? winner
          ? aiMode
            ? winner === 1
              ? "You win!"
              : "Bot wins"
            : `Player ${winner} wins`
          : "Draw"
        : isBotTurn
          ? "Bot thinking…"
          : play
            ? aiMode
              ? "Your turn"
              : `Player ${1 + activePlayer} to move`
            : "Waiting for a reply"}
    </span>
  );

  if (isBank) {
    return (
      <GameFrame
        className="pebbles-frame"
        adoptSlots
        status={statusNode}
        statusExtra={
          <div className="pebble-turn-pills" aria-label="Players">
            <span
              className={`game-status-pill${!done && activePlayer === 0 ? " active" : ""}`}
            >
              ◆ {p1Label}
            </span>
            <span
              className={`game-status-pill${!done && activePlayer === 1 ? " active" : ""}`}
            >
              ● {p2Label}
            </span>
          </div>
        }
        modeLabel={modeLabel}
        actions={
          done ? (
            isCustomPebbles ? (
              <button
                id="rematch"
                type="button"
                className="cta-primary"
                onClick={() => {
                  setCustomBanks([...PEBBLE_PRESETS[presetIdx].banks]);
                  setCustomTurn(0);
                }}
              >
                Play again
              </button>
            ) : effectiveLocal ? (
              <div className="rematch-host" ref={rematchHostRef} />
            ) : undefined
          ) : canHumanAct ? (
            <span className="game-action-hint">
              {aiMode
                ? "Your turn · choose stones from one bank"
                : `Player ${1 + activePlayer} · choose stones from one bank`}
            </span>
          ) : isBotTurn ? (
            <span className="game-action-hint">Bot is choosing a bank…</span>
          ) : undefined
        }
      >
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

        <div className="pebbles-stage">
          <div className="bank stones">
            {board.map((n, i) => (
              <div
                key={i}
                className="pebble-col"
                aria-label={`Bank ${i + 1}: ${n} stones`}
              >
                <div className="pebble-col-head">
                  <small>Bank {i + 1}</small>
                  <strong className="pebble-count">{n}</strong>
                </div>
                <div className={`basin${n === 0 ? " empty" : ""}`}>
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
                  {!n && <span className="basin-empty">Empty</span>}
                </div>
              </div>
            ))}
          </div>

          {!done && (
            <div className="stone-actions">
              {isCustomPebbles
                ? board.map((size, bankIdx) =>
                    Array.from({ length: size }, (_, k) => {
                      const take = k + 1;
                      return (
                        <button
                          key={`${bankIdx}-${take}`}
                          type="button"
                          style={{ gridColumn: bankIdx + 1 }}
                          aria-label={`Bank ${bankIdx + 1} · take ${take}`}
                          disabled={isBotTurn}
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
                          Take {take}
                        </button>
                      );
                    }),
                  )
                : result.options.map((text, i) => {
                    if (!text) return null;
                    const m = /Bank (\d+) · take (\d+)/i.exec(text);
                    const spec = m
                      ? { bank: Number(m[1]) - 1, take: Number(m[2]) }
                      : null;
                    return (
                      <button
                        key={i}
                        type="button"
                        style={{ gridColumn: i === 0 ? 1 : i < 3 ? 2 : 3 }}
                        aria-label={text}
                        id={"move" + i}
                        disabled={!canHumanAct}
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
          )}
        </div>
      </GameFrame>
    );
  }

  return (
    <GameFrame
      className="edges-frame"
      adoptSlots
      status={statusNode}
      statusExtra={
        <div className="edge-score-pills" aria-label="Scores">
          <span
            className={`game-status-pill${!done && activePlayer === 0 ? " active" : ""}`}
          >
            ◆ {p1Label} <strong>{totals[0]}</strong>
          </span>
          <span className="edge-vs" aria-hidden="true">
            vs
          </span>
          <span
            className={`game-status-pill${!done && activePlayer === 1 ? " active" : ""}`}
          >
            ● {p2Label} <strong>{totals[1]}</strong>
          </span>
        </div>
      }
      modeLabel={modeLabel}
      actions={
        !done && board.length > 0 ? (
          <>
            <button
              id="move0"
              type="button"
              className="cta-primary edge-action-btn"
              disabled={!canHumanAct}
              aria-label={result.options[0] || `Left · ${board[0]}`}
              onClick={() => {
                playTap();
                play?.(log + "0");
              }}
            >
              ← Take Left ({board[0]})
            </button>
            {board.length > 1 && (
              <button
                id="move1"
                type="button"
                className="cta-primary edge-action-btn"
                disabled={!canHumanAct}
                aria-label={
                  result.options[1] || `Right · ${board[board.length - 1]}`
                }
                onClick={() => {
                  playTap();
                  play?.(log + "1");
                }}
              >
                Take Right ({board[board.length - 1]}) →
              </button>
            )}
          </>
        ) : done && effectiveLocal ? (
          <div className="rematch-host" ref={rematchHostRef} />
        ) : undefined
      }
    >
      <div className="edges-stage">
        <div className="bank market" data-count={board.length}>
          {board.map((n, i) => {
            const isLeft = i === 0;
            const isRight = board.length > 1 && i === board.length - 1;
            const choice = isLeft ? 0 : isRight ? 1 : -1;
            return (
              <button
                key={`${i}-${n}`}
                type="button"
                className={`market-card${choice >= 0 ? " edge-active" : ""}${isLeft ? " edge-left" : ""}${isRight ? " edge-right" : ""}`}
                disabled={!canHumanAct || choice < 0}
                aria-label={choice < 0 ? `Card ${n}` : result.options[choice]}
                onClick={() => {
                  if (choice < 0) return;
                  playTap();
                  play?.(log + choice);
                }}
              >
                <span className="market-card-value">{n}</span>
                <svg viewBox="0 0 48 86" aria-hidden="true">
                  {Array.from({ length: n }, (_, j) => (
                    <path
                      key={j}
                      transform={`translate(${n % 2 && j === n - 1 ? 24 : 14 + 20 * (j % 2)} ${12 + Math.floor(j / 2) * 20})`}
                      d="M0 -8L6 0 0 8 -6 0Z"
                    />
                  ))}
                </svg>
                <small className="edge-cue" aria-hidden="true">
                  {isLeft ? "← Left" : isRight ? "Right →" : "Locked"}
                </small>
              </button>
            );
          })}
        </div>
      </div>
    </GameFrame>
  );
}
