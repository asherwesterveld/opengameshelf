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
        {kind === "race" ? (
          <Race
            totals={totals}
            log={log}
            play={active ? () => play?.(log + roll()) : undefined}
          />
        ) : (
          <div className="hv-layout">
            <div className="hv-left">
              {showModeToggle && (
                <div className="mode-preset-row" role="group" aria-label="Scorecard variant">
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
              {!useClassic && log && (
                <div className="last-hand">
                  <span>
                    P{((quick.turn - 1) % seats) + 1} ·{" "}
                    {rows[+log.at(-6)!].split(" ·")[0]}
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
                <div className="dice" aria-label="Hold dice between rolls">
                  {dice.length === 0
                    ? Array.from({ length: 5 }, (_, i) => (
                        <div key={i} className="die-slot" aria-hidden="true">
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
                          <span>{held[i] ? "Held" : "Hold"}</span>
                        </button>
                      ))}
                </div>
              )}
            </div>
            <div className="hv-right">
              <div
                className="ledger"
                style={{
                  gridTemplateColumns: `minmax(0,1fr) repeat(${seats}, minmax(28px,12%))`,
                }}
              >
                <b>Scorecard</b>
                {totals.map((_, i) => (
                  <b key={i} className={!done && p === i ? "turn" : ""}>
                    P{i + 1}
                  </b>
                ))}
                {activeRows.map((r, i) => (
                  <button
                    key={i}
                    id={"score" + i}
                    disabled={!active || !rolls || i in cards[p]}
                    onClick={() => {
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
                    }}
                  >
                    <span>{r}</span>
                    {cards.map((c, j) => {
                      const option = active && rolls > 0 && j === p && !(i in c);
                      return (
                        <strong key={j} className={option ? "option" : ""}>
                          {option ? "+" + scoreRow(dice)[i] : (c[i] ?? "–")}
                        </strong>
                      );
                    })}
                  </button>
                ))}
                {useClassic && (
                  <>
                    <b>Upper +35 (63+)</b>
                    {upperTotals.map((u, j) => (
                      <b key={j}>{u >= 63 ? "+35" : `${u}/63`}</b>
                    ))}
                  </>
                )}
                <b>Total</b>
                {totals.map((score, j) => (
                  <b key={j} className={done && score === best ? "turn" : ""}>
                    {score}
                  </b>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      {kind === "dice" && active && (
        <div className="game-action-bar">
          <button
            id="roll"
            className="cta-primary"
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
            {rolls === 0
              ? "Roll five · 3 left"
              : rolls < 3
                ? `Reroll · ${3 - rolls} left`
                : "Pick a scorecard row"}
          </button>
        </div>
      )}
    </>
  );
}
