import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Race, Die } from "./Race";
import { classicPoints, classicRows, match } from "./engine/games";
import { playRoll, playTap } from "./shell/sound";
import { GameFrame } from "./components/GameFrame";
import { getGameMenu, registerGameMenu } from "./shell/gameMenu";
const roll = () => Math.floor(Math.random() * 6) + 1;
export const rows = classicRows;

const RACE_SYMBOLS = ["◆", "●", "▲", "■"];
const RACE_RULES_TEXT =
  "Roll to race to space 36. Climb ladders (3→14, 8→19, 12→26, 25→34), slide down snakes (17→5, 22→11, 31→18, 35→23), and bounce back past 36. Highest space wins after 512 rolls.";
const DICE_RULES_TEXT =
  "Roll five dice up to three times, holding any between rolls. Bank one of 13 rows each turn. Score 63+ in Upper for a +35 bonus. Highest total wins.";

const LOWER_BADGES: { label: string; short?: string }[] = [
  { label: "3×" },
  { label: "4×" },
  { label: "⌂" },
  { label: "Sm", short: "str" },
  { label: "Lg", short: "str" },
  { label: "5×" },
  { label: "?" },
];

const PIP_LAYOUTS: number[][] = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

function MiniDie({ n }: { n: number }) {
  return (
    <svg aria-hidden="true" className="hv-mini-die" viewBox="0 0 36 36">
      {PIP_LAYOUTS[n].map((idx) => (
        <circle
          key={idx}
          cx={9 + (idx % 3) * 9}
          cy={9 + Math.floor(idx / 3) * 9}
          r={n === 1 ? 3.8 : 2.8}
          fill="#f6c97b"
        />
      ))}
    </svg>
  );
}

type Hand = { dice: number[]; held: boolean[]; rolls: number };
export function Table({
  kind,
  seats = 2,
  log,
  play,
  hand,
  onHand,
  local = false,
}: {
  seats?: number;
  kind: "race" | "dice";
  log: string;
  hand?: Hand;
  onHand?: (h: Hand) => void;
  play?: (s: string) => void;
  local?: boolean;
}) {
  const [dice, setDice] = useState<number[]>(hand?.dice ?? []),
    [held, setHeld] = useState<boolean[]>(hand?.held ?? Array(5).fill(false)),
    [rolls, setRolls] = useState(hand?.rolls ?? 0);
  const hvSlotHostRef = useRef<HTMLDivElement>(null);
  const rematchHostRef = useRef<HTMLDivElement>(null);

  const state = match(kind, log, seats);
  const p = state.turn % seats;
  const done = state.done;
  const cards = state.cards;
  const upperTotals = state.upperTotals;
  const totals = state.totals;

  const best = Math.max(...totals);
  const leaders = totals.flatMap((v, i) => (v === best ? [i + 1] : []));
  const active = !done && !!play;

  useEffect(() => {
    const current = getGameMenu();
    registerGameMenu({
      ...current,
      rulesText: kind === "race" ? RACE_RULES_TEXT : DICE_RULES_TEXT,
    });
  }, [kind]);

  useLayoutEffect(() => {
    const restored: { el: HTMLElement; parent: HTMLElement; next: Node | null }[] = [];
    if (kind === "dice") {
      const host = hvSlotHostRef.current;
      if (host) {
        for (const id of ["send", "extra"]) {
          const el = document.getElementById(id);
          if (el && el.parentElement && !host.contains(el)) {
            restored.push({ el, parent: el.parentElement, next: el.nextSibling });
            host.append(el);
          }
        }
      }
    }
    if (done && local) {
      const rHost = rematchHostRef.current;
      const rematchBtn = document.getElementById("rematch");
      if (rHost && rematchBtn && rematchBtn.parentElement && !rHost.contains(rematchBtn)) {
        restored.push({
          el: rematchBtn,
          parent: rematchBtn.parentElement,
          next: rematchBtn.nextSibling,
        });
        rHost.append(rematchBtn);
      }
    }
    return () => {
      for (let i = restored.length - 1; i >= 0; i--) {
        const { el, parent, next } = restored[i];
        if (parent.isConnected) {
          parent.insertBefore(el, next && next.parentNode === parent ? next : null);
        }
      }
    };
  }, [kind, done, local]);

  const commitScore = (i: number) => {
    playTap();
    play?.(log + i.toString(36) + dice.join(""));
  };

  const renderHvRow = (i: number) => {
    const label = rows[i];
    const isUpper = i < 6;
    const badgeInfo = isUpper ? null : LOWER_BADGES[i - 6];
    const preview = active && rolls > 0 ? classicPoints(dice)[i] : 0;

    return (
      <div
        key={i}
        className="hv-row"
        style={{
          gridTemplateColumns: `var(--hv-badge-size, 42px) repeat(${seats}, minmax(0, 1fr))`,
        }}
      >
        <div
          className={`hv-badge${isUpper ? " hv-badge-die" : ""}`}
          title={label}
          aria-label={label}
        >
          {isUpper ? (
            <MiniDie n={i + 1} />
          ) : (
            <>
              <span className="hv-badge-glyph">{badgeInfo?.label}</span>
              {badgeInfo?.short && (
                <span className="hv-badge-sub">{badgeInfo.short}</span>
              )}
            </>
          )}
        </div>
        {cards.map((c, j) => {
          const filled = i in c;
          const isTurn = active && j === p;
          const option = isTurn && rolls > 0 && !filled;
          if (isTurn) {
            return (
              <button
                key={j}
                type="button"
                id={"score" + i}
                aria-label={`${label}, Player ${j + 1}${option ? `, score ${preview}` : filled ? `, scored ${c[i]}` : ""}`}
                className={`hv-cell${option ? " option" : ""}${filled ? " filled" : ""}`}
                disabled={!active || !rolls || filled}
                onClick={() => commitScore(i)}
              >
                {option ? `+${preview}` : filled ? c[i] : ""}
              </button>
            );
          }
          return (
            <span
              key={j}
              className={`hv-cell hv-cell-passive${filled ? " filled" : ""}`}
              aria-label={`${label}, Player ${j + 1}${filled ? `, scored ${c[i]}` : ", open"}`}
            >
              {filled ? c[i] : ""}
            </span>
          );
        })}
      </div>
    );
  };

  if (kind === "race") {
    return (
      <GameFrame
        className="race-frame"
        adoptSlots
        status={
          <div
            role="status"
            id="status"
            className={`game-status-pill${done || active ? " active" : ""}`}
          >
            {done ? (
              <span id="winner">
                {leaders.length > 1
                  ? "Draw · players " + leaders.join(", ")
                  : `Player ${leaders[0]} wins!`}
              </span>
            ) : active ? (
              local ? `Player ${p + 1} to move` : `Your turn · Player ${p + 1}`
            ) : (
              "Waiting for a reply"
            )}
          </div>
        }
        statusExtra={
          <div className="race-score-pills" aria-label="Player positions">
            {totals.map((v, i) => (
              <span
                key={i}
                className={`game-status-pill race-pill${!done && active && p === i ? " active" : ""}`}
              >
                <span className="race-pill-mark" aria-hidden="true">
                  {RACE_SYMBOLS[i]}
                </span>
                <span>P{i + 1}</span>
                <strong>{v || 0}</strong>
              </span>
            ))}
          </div>
        }
        modeLabel={local ? "Pass & play" : "By message"}
        actions={
          active ? (
            <button
              id="roll"
              type="button"
              className="cta-primary"
              onClick={() => {
                playRoll();
                play?.(log + roll());
              }}
            >
              Roll die
            </button>
          ) : done && local ? (
            <div className="rematch-host" ref={rematchHostRef} />
          ) : undefined
        }
      >
        <Race
          totals={totals}
          log={log}
          play={active ? () => play?.(log + roll()) : undefined}
        />
      </GameFrame>
    );
  }

  const leftIndices = [0, 1, 2, 3, 4, 5];
  const rightIndices = [6, 7, 8, 9, 10, 11, 12];
  const rollsLeft = 3 - rolls;

  return (
    <div className="hv-shell">
      <div className="hv-topbar">
        <div className="hv-scoreboard" role="status" id="status" aria-live="polite">
          {done ? (
            <span id="winner">
              {leaders.length > 1
                ? `Draw · P${leaders.join(" & P")} (${best})`
                : `P${leaders[0]} wins · ${best}`}
            </span>
          ) : (
            totals.map((score, i) => (
              <span key={i} className="hv-score-slot">
                {i > 0 && <span className="hv-vs">vs</span>}
                <span className={`hv-player-pill${!done && p === i ? " active" : ""}`}>
                  <span className="hv-p-label">P{i + 1}</span>
                  <strong className="hv-p-score">{score}</strong>
                </span>
              </span>
            ))
          )}
        </div>
      </div>

      <div className={`hv-board${seats > 2 ? " hv-multi" : ""}`}>
        <div className="hv-col">
          <div className="hv-col-head">Upper</div>
          <div className="hv-col-rows">
            {leftIndices.map(renderHvRow)}
            <div
              className="hv-row hv-bonus-row"
              style={{
                gridTemplateColumns: `var(--hv-badge-size, 42px) repeat(${seats}, minmax(0, 1fr))`,
              }}
            >
              <div className="hv-bonus-label">
                <small>BONUS</small>
                <strong>+35</strong>
              </div>
              {upperTotals.map((u, j) => (
                <span
                  key={j}
                  className={`hv-bonus-pill${u >= 63 ? " earned" : ""}`}
                  aria-label={`Player ${j + 1} upper bonus ${u} of 63`}
                >
                  {u >= 63 ? "+35" : (
                    <>
                      <strong>{u}</strong>
                      <span>/63</span>
                    </>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="hv-col">
          <div className="hv-col-head">Lower</div>
          <div className="hv-col-rows">
            {rightIndices.map(renderHvRow)}
          </div>
        </div>
      </div>

      {!local && log && (
        <div className="last-hand hv-last-hand">
          <span>
            P{((state.turn - 1) % seats) + 1} · {rows[parseInt(log.at(-6)!, 36)].split(" ·")[0]}
          </span>
          {log
            .slice(-5)
            .split("")
            .map((v, i) => (
              <span key={i} aria-label={v}>
                <Die n={+v} />
              </span>
            ))}
        </div>
      )}

      <div className="game-dom-slots hv-slots" ref={hvSlotHostRef} />

      {active && (
        <div className="hv-dock">
          <div className="dice hv-dice" aria-label="Hold dice between rolls">
            {dice.length === 0
              ? Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="die-slot hv-die-slot" aria-hidden="true">
                    <span>?</span>
                  </div>
                ))
              : dice.map((v, i) => (
                  <button
                    key={i}
                    id={"die" + i}
                    aria-label={`Die ${i + 1}: ${v}, ${held[i] ? "release" : "hold"}`}
                    aria-pressed={!!held[i]}
                    className={held[i] ? "" : "alt"}
                    onClick={() => {
                      const next = [...held];
                      next[i] = !next[i];
                      setHeld(next);
                      onHand?.({ held: next, dice, rolls });
                    }}
                  >
                    <Die n={v} />
                  </button>
                ))}
          </div>
          <div className="game-action-bar hv-action-bar">
            <button
              id="roll"
              className="cta-primary hv-roll-btn"
              disabled={rolls === 3}
              onClick={() => {
                playRoll();
                const nextDice = Array.from({ length: 5 }, (_, i) =>
                  held[i] ? dice[i] : roll(),
                );
                setDice(nextDice);
                onHand?.({ dice: nextDice, held, rolls: rolls + 1 });
                setRolls(rolls + 1);
              }}
            >
              {rolls < 3 ? (
                <>
                  <span>Roll dice</span>
                  <span className="hv-roll-badge" aria-label={`${rollsLeft} rolls left`}>
                    {rollsLeft}
                  </span>
                </>
              ) : (
                <span>Pick a category</span>
              )}
            </button>
          </div>
        </div>
      )}

      {done && local && (
        <div className="hv-dock">
          <div className="game-action-bar hv-action-bar" ref={rematchHostRef} />
        </div>
      )}
    </div>
  );
}
