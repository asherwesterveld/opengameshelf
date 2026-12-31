import { useState } from "react";
import { Race, Die } from "./Race";
import { classicPoints, classicRows, match, points } from "./engine/games";
import { playRoll, playTap } from "./shell/sound";
const roll = () => Math.floor(Math.random() * 6) + 1;
export const rows = [
  "Evens · sum",
  "Odds · sum",
  "Three alike · sum",
  "All different · 25",
  "Five alike · 40",
  "Free choice · sum",
];
const QUICK_BADGES: { label: string; short: string }[] = [
  { label: "2·4·6", short: "Evens" },
  { label: "1·3·5", short: "Odds" },
  { label: "3×", short: "3 alike" },
  { label: "25", short: "All diff" },
  { label: "40", short: "5 alike" },
  { label: "?", short: "Choice" },
];
const CLASSIC_LOWER_BADGES: { label: string; short: string }[] = [
  { label: "3×", short: "3 alike" },
  { label: "4×", short: "4 alike" },
  { label: "⌂", short: "Full house" },
  { label: "Sm", short: "Small str" },
  { label: "Lg", short: "Large str" },
  { label: "5×", short: "5 alike" },
  { label: "?", short: "Chance" },
];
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
  const [classicMode, setClassicMode] = useState(false);
  const [classicCards, setClassicCards] = useState<Record<number, number>[]>(
    () => Array.from({ length: seats }, () => ({})),
  );
  const [classicTurn, setClassicTurn] = useState(0);
  const [dice, setDice] = useState<number[]>(hand?.dice ?? []),
    [held, setHeld] = useState<boolean[]>(hand?.held ?? Array(5).fill(false)),
    [rolls, setRolls] = useState(hand?.rolls ?? 0);

  const quick = match(kind, log, seats);
  const useClassic = kind === "dice" && local && classicMode;
  const p = useClassic ? classicTurn % seats : quick.turn % seats;
  const done = useClassic ? classicTurn === seats * classicRows.length : quick.done;
  const cards = useClassic ? classicCards : quick.cards;
  const upperTotals = useClassic
    ? classicCards.map((c) =>
        [0, 1, 2, 3, 4, 5].reduce((acc, idx) => acc + (c[idx] ?? 0), 0),
      )
    : [];
  const totals = useClassic
    ? classicCards.map((c, idx) => {
        const raw = Object.values(c).reduce((a, b) => a + b, 0);
        return raw + (upperTotals[idx] >= 63 ? 35 : 0);
      })
    : quick.totals;

  const best = Math.max(...totals);
  const leaders = totals.flatMap((v, i) => (v === best ? [i + 1] : []));
  const active = !done && !!play;
  const activeRows = useClassic ? classicRows : rows;
  const scoreRow = (d: number[]) => (useClassic ? classicPoints(d) : points(d));
  const showModeToggle =
    kind === "dice" && local && !log && rolls === 0 && classicTurn === 0;

  const commitScore = (i: number) => {
    playTap();
    if (useClassic) {
      const nextCards = cards.map((c, j) =>
        j === p ? { ...c, [i]: scoreRow(dice)[i] } : c,
      );
      setClassicCards(nextCards);
      setClassicTurn((t) => t + 1);
      setDice([]);
      setHeld(Array(5).fill(false));
      setRolls(0);
    } else {
      play?.(log + i + dice.join(""));
    }
  };

  const renderHvRow = (i: number) => {
    const label = activeRows[i];
    const isClassicUpper = useClassic && i < 6;
    const badgeInfo = useClassic
      ? isClassicUpper
        ? null
        : CLASSIC_LOWER_BADGES[i - 6]
      : QUICK_BADGES[i];
    const preview = active && rolls > 0 ? scoreRow(dice)[i] : 0;

    return (
      <div
        key={i}
        className="hv-row"
        style={{
          gridTemplateColumns: `var(--hv-badge-size, 44px) repeat(${seats}, minmax(0, 1fr))`,
        }}
      >
        <div
          className={`hv-badge${isClassicUpper ? " hv-badge-die" : ""}`}
          title={label}
          aria-label={label}
        >
          {isClassicUpper ? (
            <Die n={i + 1} />
          ) : (
            <>
              <span className="hv-badge-glyph">{badgeInfo?.label}</span>
              {!useClassic && badgeInfo?.short && (
                <span className="hv-badge-sub">{badgeInfo.short}</span>
              )}
              {useClassic && (badgeInfo?.label === "Sm" || badgeInfo?.label === "Lg") && (
                <span className="hv-badge-sub">str</span>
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
      <>
        <div className="game-status-strip">
          <div role="status" id="status">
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
          <span className="game-status-mode">
            {local ? "Pass & Play" : "By message"}
          </span>
        </div>
        <div className="game-play-area">
          <Race
            totals={totals}
            log={log}
            play={active ? () => play?.(log + roll()) : undefined}
          />
        </div>
      </>
    );
  }

  const leftIndices = useClassic ? [0, 1, 2, 3, 4, 5] : [0, 1, 2];
  const rightIndices = useClassic ? [6, 7, 8, 9, 10, 11, 12] : [3, 4, 5];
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
        {showModeToggle && (
          <div className="mode-preset-row hv-mode-toggle" role="group" aria-label="Scorecard variant">
            <button
              type="button"
              className={!classicMode ? "active" : "alt"}
              onClick={() => setClassicMode(false)}
            >
              Quick (6)
            </button>
            <button
              type="button"
              className={classicMode ? "active" : "alt"}
              onClick={() => setClassicMode(true)}
            >
              Classic (13)
            </button>
          </div>
        )}
      </div>

      <div className={`hv-board${useClassic ? " hv-classic" : " hv-quick"}${seats > 2 ? " hv-multi" : ""}`}>
        <div className="hv-col">
          <div className="hv-col-head">{useClassic ? "Upper" : "Basics"}</div>
          <div className="hv-col-rows">
            {leftIndices.map(renderHvRow)}
            {useClassic && (
              <div
                className="hv-row hv-bonus-row"
                style={{
                  gridTemplateColumns: `var(--hv-badge-size, 44px) repeat(${seats}, minmax(0, 1fr))`,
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
            )}
          </div>
        </div>

        <div className="hv-col">
          <div className="hv-col-head">{useClassic ? "Lower" : "Combos"}</div>
          <div className="hv-col-rows">
            {rightIndices.map(renderHvRow)}
          </div>
        </div>
      </div>

      {!useClassic && log && (
        <div className="last-hand hv-last-hand">
          <span>
            P{((quick.turn - 1) % seats) + 1} · {rows[+log.at(-6)!].split(" ·")[0]}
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
                  <span>ROLL</span>
                  <span className="hv-roll-badge" aria-label={`${rollsLeft} rolls left`}>
                    {rollsLeft}
                  </span>
                </>
              ) : (
                <span>Pick a cell</span>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
