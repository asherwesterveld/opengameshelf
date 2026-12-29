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
  return (
    <>
      <div className="bank">
        {board.map((n, i) => (
          <b key={i}>
            {!rules[kind].bank ? n : `${i + 1}: ${"●".repeat(n) || "–"}`}
          </b>
        ))}
      </div>
      {!rules[kind].bank && (
        <p>
          Player 1: {totals[0]} · Player 2: {totals[1]}
        </p>
      )}
      <p role="status" id={done ? "winner" : "status"}>
        {done
          ? winner
            ? `Player ${winner} wins`
            : "Draw"
          : `Player ${1 + (turn % 2)} to move`}
      </p>
      <div className="row">
        {options.map(
          (text, i) =>
            text && (
              <button
                key={i}
                id={"move" + i}
                disabled={!play}
                onClick={() => play?.(log + i)}
              >
                {text}
              </button>
            ),
        )}
      </div>
    </>
  );
}
