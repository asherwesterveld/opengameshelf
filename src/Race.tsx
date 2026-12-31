import { useState } from "react";
import { jumps, match } from "./engine/games";
import { center, journey } from "./engine/race";
import { playRoll } from "./shell/sound";
import "./table.css";
const colors = ["#f6bc48", "#58c7d2", "#f58c89", "#bb9cf6"];
const symbols = ["◆", "●", "▲", "■"];
export function Die({ n }: { n: number }) {
  return (
    <svg aria-hidden="true" className="pip" viewBox="0 0 50 50">
      <rect y="3" width="50" height="47" rx="10" fill="#aa9072" />
      <rect width="50" height="46" rx="10" fill="#fff2d2" />
      {[
        [],
        [4],
        [0, 8],
        [0, 4, 8],
        [0, 2, 6, 8],
        [0, 2, 4, 6, 8],
        [0, 2, 3, 5, 6, 8],
      ][n].map((i) => (
        <circle
          key={i}
          cx={12 + (i % 3) * 13}
          cy={10 + Math.floor(i / 3) * 13}
          r={n === 1 ? 6 : 4}
          fill={n === 1 ? "#c04a32" : "#292d28"}
        />
      ))}
    </svg>
  );
}
const bends: Record<number, string> = {
  17: "C355 417 537 464 450 550",
  22: "C336 339 116 340 150 450",
  31: "C426 152 511 180 483 246 Q460 309 550 350",
  35: "C65 122 230 166 150 250",
};
const routes = Object.entries(jumps).map(([k, to]) => {
  const from = +k,
    [x, y] = center(from),
    [u, v] = center(to),
    up = to > from;
  const segment = up ? `L${u} ${v}` : bends[from];
  const path = `M${x} ${y} ${segment}`;
  return { from, to, x, y, u, v, up, path, segment };
});
function Route({ r }: { r: (typeof routes)[number] }) {
  const { x, y, u, v, from, to, path, up } = r;
  const length = Math.hypot(u - x, v - y),
    n = Math.floor(length / 25);
  return (
    <g data-route={from} strokeLinecap="round" fill="none">
      <title>
        {up ? "Ladder" : "Snake"}: {from} to {to}
      </title>
      {up ? (
        <g
          transform={`translate(${x} ${y}) rotate(${(Math.atan2(v - y, u - x) * 180) / Math.PI + 90})`}
        >
          {[
            ["#173831", 14],
            ["#57926b", 8],
          ].map(([color, width]) => (
            <g key={color} stroke={String(color)} strokeWidth={width}>
              <path d={`M-14 7v-${length + 14} M14 7v-${length + 14}`} />
              {Array.from({ length: n }, (_, i) => (
                <path
                  key={i}
                  d={`M-14 ${(-(i + 0.5) * length) / n}h28`}
                  stroke={width === 8 ? "#add77b" : undefined}
                />
              ))}
            </g>
          ))}
        </g>
      ) : (
        <>
          <path d={path} stroke="#532b26" strokeWidth="28" />
          <path d={path} stroke="#ce5437" strokeWidth="21" />
          <path
            d={path}
            stroke="#ffbc66"
            strokeWidth="12"
            strokeDasharray="2 21"
          />
          <g
            transform={`translate(${x} ${y}) rotate(${from === 22 ? 24 : -22})`}
          >
            <path
              d="M0 -11v-16l-6 -5m6 5 6 -5"
              stroke="#9d3329"
              strokeWidth="4"
            />
            <ellipse
              cy="-2"
              rx="22"
              ry="19"
              fill="#e66845"
              stroke="#532b26"
              strokeWidth="4"
            />
            {[-9, 9].map((i) => (
              <g key={i}>
                <circle cx={i} cy="-4" r="7" fill="#fff6ca" />
                <circle cx={i} cy="-6" r="3.8" fill="#312524" />
              </g>
            ))}
          </g>
        </>
      )}
    </g>
  );
}
export function Race({
  log,
  totals,
  play,
}: {
  log: string;
  totals: number[];
  play?: () => void;
}) {
  const [repeat, replay] = useState(0);
  const actor = (log.length - 1) % totals.length,
    nextPlayer = log.length % totals.length,
    die = Number(log.at(-1) || 0);
  const origin = log
    ? match("race", log.slice(0, -1), totals.length).totals[actor]
    : 0;
  const trip = die ? journey(origin, die) : null;
  const jump = routes.find((r) => r.from === trip?.land);
  const trail = trip
    ? "M" +
      [origin, ...trip.steps].map((n) => center(n).join(" ")).join(" L") +
      (jump ? " " + jump.segment : "")
    : "";
  const duration = die * 0.105 + (jump ? (jump.up ? 0.45 : 0.75) : 0);
  const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  return (
    <div className="race-game">
      <div className="players">
        {totals.map((v, i) => (
          <span
            key={i}
            className={play && nextPlayer === i ? "active" : ""}
            style={{ borderColor: colors[i] }}
          >
            <b style={{ color: colors[i] }}>
              {symbols[i]} P{i + 1}
            </b>{" "}
            {v || "Start"}
          </span>
        ))}
      </div>
      <svg
        key={`${log}:${repeat}`}
        className="race-board"
        role="img"
        aria-label={`Snakes and ladders, 1 at bottom left, finish at top left. ${routes.map((r) => r.from + " to " + r.to).join(", ")}`}
        viewBox="-6 -6 612 612"
      >
        {Array.from({ length: 36 }, (_, i) => {
          const [x, y] = center(i + 1);
          return (
            <rect
              key={i}
              x={x - 49}
              y={y - 49}
              width="98"
              height="98"
              rx="9"
              fill={
                i === 35
                  ? "#f4c05e"
                  : i === 0
                    ? "#c7dc95"
                    : i % 2
                      ? "#ded1ac"
                      : "#f9e9c5"
              }
            />
          );
        })}
        {routes.map((r) => (
          <Route key={r.from} r={r} />
        ))}
        {Array.from({ length: 36 }, (_, i) => {
          const [x, y] = center(i + 1);
          return (
            <text
              key={i}
              x={x - 42}
              y={y - 19}
              fontSize="25"
              fontWeight="850"
              fill="#322d24"
              stroke="#faebc9"
              strokeWidth="5"
              paintOrder="stroke"
            >
              {i + 1}
            </text>
          );
        })}
        <path
          d="M37 43v38 M40 44h38l-10 12 10 12H40Z"
          fill="#bd492b"
          stroke="#552d20"
          strokeWidth="4"
        />
        {totals.map((v, i) => {
          if (!v) return null;
          const [x, y] = center(v),
            group = totals.flatMap((n, j) => (n === v ? [j] : [])),
            slot = group.indexOf(i),
            crowd = group.length > 1;
          const target = [
            x + (crowd ? (slot % 2 ? 25 : -14) : 5),
            y + (crowd ? (slot < 2 ? -7 : 30) : 7),
          ];
          return (
            <g
              key={i}
              data-piece={i + 1}
              data-space={v}
              transform={
                actor === i && motion ? undefined : `translate(${target})`
              }
            >
              {actor === i && motion && (
                <animateMotion
                  fill="freeze"
                  begin="0s"
                  dur={`${duration}s`}
                  path={`${trail} L${target}`}
                  additive="replace"
                  calcMode="paced"
                />
              )}
              <g transform={crowd ? "scale(.74)" : ""}>
                <circle cy="3" r="25" fill="#302922" />
                <circle
                  r="23"
                  fill={colors[i]}
                  stroke="#302922"
                  strokeWidth="4"
                />
                <circle r="18" fill="none" stroke="#fff8" strokeWidth="2" />
                <text textAnchor="middle" y="9" fontSize="25" fill="#25231e">
                  {symbols[i]}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      <div className="race-controls">
        {trip ? (
          <button
            className="last-roll"
            disabled={!motion}
            aria-label="Replay last roll"
            onClick={() => replay(repeat + 1)}
          >
            <Die n={die} />
            <span>
              P{actor + 1} rolled {die}
              {trip.bounced ? " · bounced" : ""}
              <br />
              {origin || "Start"} → {trip.land}
              {jump
                ? ` ${jump.up ? "↗ climbed" : "↘ slid"} to ${trip.end}`
                : ""}
            </span>
          </button>
        ) : (
          <span>First to 36 wins</span>
        )}
      </div>
      <details>
        <summary>Rules & routes · {log.length} rolls</summary>
        <p>
          Follow the winding numbers. Climb from a ladder’s foot or slide from a
          snake’s head. Bounce back any extra steps past 36. After 512 rolls,
          highest space wins.
        </p>
        {[true, false].map((up) => (
          <p key={String(up)}>
            {up ? "Ladders" : "Snakes"} ·{" "}
            {routes
              .filter((r) => r.up === up)
              .map((r) => `${r.from} → ${r.to}`)
              .join(" · ")}
          </p>
        ))}
      </details>
      {play && (
        <div className="game-action-bar">
          <button
            id="roll"
            className="cta-primary"
            onClick={() => {
              playRoll();
              play();
            }}
          >
            Roll die
          </button>
        </div>
      )}
    </div>
  );
}
