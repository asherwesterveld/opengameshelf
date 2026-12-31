import { useState } from "react";
import { play as replay, rules } from "./engine/play";
export function RuleTable({
  kind,
  log,
  play,
}: {
  kind: string;
  log: string;
  play?: (log: string) => void;
}) {
  const result = replay(kind, log);
  if (!("board" in result)) throw Error();
  const { board, totals, turn, winner, done, options } = result;
  const activePlayer = turn % 2;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const preview = (() => {
    if (!rules[kind].bank || hoverIdx === null) return null;
    const text = options[hoverIdx];
    const m = /Bank (\d+) · take (\d+)/i.exec(text || "");
    if (!m) return null;
    return { bank: Number(m[1]) - 1, take: Number(m[2]) };
  })();
  return (
    <>
      {rules[kind].bank ? (
        <>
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
                        preview && preview.bank === i && j < preview.take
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
                  aria-label={choice < 0 ? `Card ${n}` : options[choice]}
                  onClick={() => play?.(log + choice)}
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
      <p role="status" id={done ? "winner" : "status"}>
        {done
          ? winner
            ? `Player ${winner} wins`
            : "Draw"
          : `Player ${1 + (turn % 2)} to move`}
      </p>
      {rules[kind].bank ? (
        <div className="stone-actions">
          {options.map(
            (text, i) =>
              text && (
                <button
                  key={i}
                  style={{ gridColumn: i === 0 ? 1 : i < 3 ? 2 : 3 }}
                  aria-label={text}
                  id={"move" + i}
                  disabled={!play}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onFocus={() => setHoverIdx(i)}
                  onBlur={() => setHoverIdx(null)}
                  onClick={() => play?.(log + i)}
                >
                  {text.split(" · ")[1]}
                </button>
              ),
          )}
        </div>
      ) : !done && play ? (
        <p>Tap either gold-edged card to claim its points.</p>
      ) : null}
    </>
  );
}
