import { useState } from "react";
import { match, jumps, points } from "./engine/games";
const roll = () => Math.floor(Math.random() * 6) + 1;
const rows = [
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
  const symbols = ["◆", "○", "▲", "■"];
  const best = Math.max(...totals);
  const leaders = totals.flatMap((v, i) => (v === best ? [i + 1] : []));
  const [dice, setDice] = useState<number[]>(hand?.dice ?? []),
    [held, setHeld] = useState<boolean[]>(hand?.held ?? Array(5).fill(false)),
    [rolls, setRolls] = useState(hand?.rolls ?? 0);
  const active = !done && !!play;
  return (
    <>
      <div>
        {totals.map((v, i) => `${symbols[i]} P${i + 1}: ${v}`).join(" · ")}
      </div>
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
        <>
          {log && `Last roll: ${log.at(-1)}`}
          <div className="track">
            {Array.from({ length: 36 }, (_, i) => {
              const row = 5 - Math.floor(i / 6),
                n = row * 6 + (row % 2 ? 6 - (i % 6) : (i % 6) + 1),
                jump = jumps[n];
              return (
                <div key={n} className={!jump ? "" : jump > n ? "up" : "down"}>
                  {n}
                  {jump ? (jump > n ? "↑" : "↓") + jump : ""}
                  <b>
                    {totals.map((v, i) => (v === n ? symbols[i] : "")).join("")}
                  </b>
                </div>
              );
            })}
          </div>
          {active && (
            <button id="roll" onClick={() => play?.(log + roll())}>
              Roll die
            </button>
          )}
        </>
      ) : (
        <>
          {log && <p>Last hand: {log.slice(-5).split("").join(" · ")}</p>}
          {active && (
            <>
              <div className="dice">
                {dice.map((v, i) => (
                  <button
                    key={i}
                    id={"die" + i}
                    aria-pressed={!!held[i]}
                    className={held[i] ? "" : "alt"}
                    onClick={() => {
                      const next = [...held];
                      next[i] = !next[i];
                      setHeld(next);
                      onHand?.({ held: next, dice, rolls });
                    }}
                  >
                    {v}
                  </button>
                ))}
              </div>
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
            </>
          )}
          <div className="scores">
            {rows.map((r, i) => (
              <button
                key={i}
                id={"score" + i}
                disabled={!active || !rolls || i in cards[p]}
                onClick={() => play?.(log + i + dice.join(""))}
              >
                {r}　{cards.map((c) => c[i] ?? "–").join(" / ")}{" "}
                {active && rolls > 0 && !(i in cards[p])
                  ? " → " + points(dice)[i]
                  : ""}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
