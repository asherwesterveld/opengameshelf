import { useState } from "react";
import { Race, Die } from "./Race";
import { match, points } from "./engine/games";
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
}: {
  seats?: number;
  kind: "race" | "dice";
  log: string;
  hand?: Hand;
  onHand?: (h: Hand) => void;
  play?: (s: string) => void;
}) {
  const { totals, cards, turn, done } = match(kind, log, seats),
    p = turn % seats;

  const best = Math.max(...totals);
  const leaders = totals.flatMap((v, i) => (v === best ? [i + 1] : []));
  const [dice, setDice] = useState<number[]>(hand?.dice ?? []),
    [held, setHeld] = useState<boolean[]>(hand?.held ?? Array(5).fill(false)),
    [rolls, setRolls] = useState(hand?.rolls ?? 0);
  const active = !done && !!play;
  return (
    <>
      <div role="status" id="status">
        {done ? (
          <span id="winner">
            {leaders.length > 1
              ? "Draw · players " + leaders.join(", ")
              : `Player ${leaders[0]} wins!`}
          </span>
        ) : active ? (
          `Player ${p + 1} to move`
        ) : (
          "Waiting for a reply"
        )}
      </div>
      {kind === "race" ? (
        <Race
          totals={totals}
          log={log}
          play={active ? () => play?.(log + roll()) : undefined}
        />
      ) : (
        <>
          {log && (
            <div className="last-hand">
              <span>
                P{((turn - 1) % seats) + 1} ·{" "}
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
            <>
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
              <div className="roll-row">
                <button
                  id="roll"
                  disabled={rolls === 3}
                  onClick={() => {
                    const nextDice = Array.from({ length: 5 }, (_, i) =>
                      held[i] ? dice[i] : roll(),
                    );
                    setDice(nextDice);
                    onHand?.({ dice: nextDice, held, rolls: rolls + 1 });
                    setRolls(rolls + 1);
                  }}
                >
                  {rolls ? `Reroll · ${3 - rolls} left` : "Roll five"}
                </button>
                <span
                  className="roll-pips"
                  aria-label={`${3 - rolls} rolls remaining`}
                >
                  {[0, 1, 2].map((k) => (
                    <i
                      key={k}
                      aria-hidden="true"
                      className={k < 3 - rolls ? "on" : ""}
                    />
                  ))}
                </span>
              </div>
            </>
          )}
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
            {rows.map((r, i) => (
              <button
                key={i}
                id={"score" + i}
                disabled={!active || !rolls || i in cards[p]}
                onClick={() => play?.(log + i + dice.join(""))}
              >
                <span>{r}</span>
                {cards.map((c, j) => {
                  const option = active && rolls > 0 && j === p && !(i in c);
                  return (
                    <strong key={j} className={option ? "option" : ""}>
                      {option ? "+" + points(dice)[i] : (c[i] ?? "–")}
                    </strong>
                  );
                })}
              </button>
            ))}
            <b>Total</b>
            {totals.map((score, j) => (
              <b key={j} className={done && score === best ? "turn" : ""}>
                {score}
              </b>
            ))}
          </div>
          {active && (
            <p>
              {rolls
                ? "Tap a die to hold it. Pick a highlighted score to end your turn."
                : "Roll up to three times per turn. Fill each row once."}
            </p>
          )}
        </>
      )}
    </>
  );
}
