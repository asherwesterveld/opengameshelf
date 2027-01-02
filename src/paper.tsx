import { createRoot } from "react-dom/client";
import { Race } from "./Race";
import { rows } from "./App";
import { ORBITS } from "./expansion/orbit";
import { rules } from "./engine/play";
import { paths } from "./pages";
import { puzzles, picker } from "./paperData";
import { OGS_LOCKUP_SVG } from "./brand";
import { SHIP_LENGTHS } from "./duel/salvo";
import { generateSudoku } from "./games/sudoku/engine";
import { generateNonogram } from "./games/nonogram/engine";
import { getPrintableNumMatch, NUMMATCH_COLS } from "./games/nummatch/engine";
import { getPrintableFlow } from "./games/flow/engine";
import "./paper.css";
const repeat = (n: number) => Array.from({ length: n }, (_, i) => i);
function Grid({
  n,
  m = n,
  cells = [],
}: {
  n: number;
  m?: number;
  cells?: (string | number)[];
}) {
  return (
    <table>
      <tbody>
        {repeat(m).map((i) => (
          <tr key={i}>
            {repeat(n).map((j) => (
              <td key={j}>{cells[i * n + j]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Content({ id, seed }: { id: string; seed: number }) {
  switch (id) {
    case "race":
      return (
        <>
          <p>
            One die, one counter each. Start off the board and follow the
            numbers. Climb ladders and slide from head to tail. Bounce back on
            overshoots. First to 36 wins.
          </p>
          <Race log="" totals={[0, 0]} />
        </>
      );
    case "dice":
      return (
        <>
          <p>
            Roll five dice up to three times, keeping any between rolls. Use
            each row once. Score zero if the roll misses. Highest total wins.
          </p>
          {repeat(2).map((i) => (
            <table key={i}>
              <tbody>
                {["Player", ...rows, "Total"].map((r) => (
                  <tr key={r}>
                    <th>{r}</th>
                    {repeat(4).map((j) => (
                      <td key={j} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </>
      );
    case "solo":
      return (
        <>
          <p>
            Fill every light. ● is on, ○ is off. A move flips a light and its
            horizontal and vertical neighbors. Mark your planned moves with
            crosses, then check each light flips the right number of times.
          </p>
          <div className="pairs">
            {puzzles.map((moves, i) => {
              const n = i < 3 ? 3 : 4;
              return (
                <div key={i}>
                  Junction {i + 1}
                  <Grid
                    n={n}
                    cells={repeat(n * n).map((j) =>
                      moves.filter(
                        (k) =>
                          Math.abs((k % n) - (j % n)) +
                            Math.abs(Math.floor(k / n) - Math.floor(j / n)) <=
                          1,
                      ).length % 2
                        ? "○"
                        : "●",
                    )}
                  />
                </div>
              );
            })}
          </div>
        </>
      );
    case "orbit":
      return (
        <>
          <p>
            Join one light per column. Stay level or move one row up or down.
            Skip blank cells. Match the row totals at right and the number of
            moons (◐).
          </p>
          {ORBITS.map((o) => (
            <div key={o.level}>
              {o.name} · {o.moons} moons
              <Grid
                n={o.sky[0].length + 1}
                m={4}
                cells={o.sky.flatMap((r, i) => [
                  ...Array.from(r, (x) =>
                    x === "m" ? "◐" : x === "*" ? "✧" : "",
                  ),
                  o.rows[i],
                ])}
              />
            </div>
          ))}
        </>
      );
    case "draft": {
      const pick = picker(seed);
      return (
        <>
          <p>
            Challenge {seed}. Circle three cards in each row. Score 10 for
            exactly twelve, zero above twelve, otherwise one per pip above five
            (minimum zero). Write your score at right.
          </p>
          <Grid
            n={5}
            m={5}
            cells={repeat(25).map((i) => (i % 5 === 4 ? "" : pick(6) + 1))}
          />
          Total __________ / 50
        </>
      );
    }
    case "edges":
      return (
        <>
          <p>
            Cut out the cards and set them out in this order. Take turns
            claiming either end. Highest total wins.
          </p>
          <Grid n={4} m={2} cells={rules.edges.start} />
        </>
      );
    case "pebbles":
      return (
        <>
          <p>
            Place one, two and three coins in the banks. Take turns removing any
            number from a single bank. Take the last coin to win.
          </p>
          <Grid n={3} m={1} cells={["●", "● ●", "● ● ●"]} />
        </>
      );
    case "triplet":
      return (
        <>
          <p>
            Take turns marking a free square. First to three in a line,
            including diagonals, wins.
          </p>
          <div className="pairs">
            {repeat(6).map((i) => (
              <Grid key={i} n={4} />
            ))}
          </div>
        </>
      );

    case "duel":
      return (
        <>
          <p>
            Six pearls each. Bid 0–4 in secret, never more than you have. Reveal
            together. Both pay. High bid takes the stars; ties carry forward
            except on the last tide. Most stars wins.
          </p>
          {repeat(3).map((i) => (
            <table key={i}>
              <tbody>
                {["Stars", "A bid", "B bid", "Winner"].map((h, j) => (
                  <tr key={h}>
                    <th>{h}</th>
                    {[2, 3, 2].map((v, k) => (
                      <td key={k}>{j === 0 ? v : ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </>
      );
    case "veil":
      return (
        <>
          <p>
            Alternate runners for six legs. Secretly mark a lane per column,
            staying level or moving one row. Show one mark. The watcher traps
            one lane in each of two different unrevealed columns. A hit scores
            the watcher 1, otherwise the runner scores 2.
          </p>
          <div className="pairs">
            {repeat(6).map((i) => (
              <div key={i}>
                Leg {i + 1} · Runner {i % 2 ? "B" : "A"}
                <Grid n={4} m={3} />
              </div>
            ))}
          </div>
        </>
      );
    case "trail":
    case "sonar":
      return (
        <>
          <p>
            Paper pairs · Hide the first map from the explorer.{" "}
            {id === "trail"
              ? "Mark five mines in the middle three rows, leaving a clear column. Cross top to bottom in adjacent steps, including diagonals. Give the adjacent mine count on each safe step. A mine ends the run."
              : "Hide three ships in separate squares. Call shots. Mark hits; on misses give the total ships in that row and column, including hits. Find all three in as few shots as possible."}
          </p>
          {["Secret map", "Explorer"].map((h) => (
            <div key={h}>
              {h}
              <Grid n={5} />
            </div>
          ))}
        </>
      );
    case "salvo":
      return (
        <>
          <p>
            Hide 3 ships (sizes {SHIP_LENGTHS.join(", ")}) on My Fleet (straight
            horizontal or vertical lines, no overlaps). Each turn call 1 shot
            per surviving ship on Enemy Waters. Mark hits (✦) and misses (·).
          </p>
          <div className="salvo-ships-note">
            Ships: <strong>■ ■ ■</strong> (3) · <strong>■ ■</strong> (2) ·{" "}
            <strong>■ ■</strong> (2)
          </div>
          <div className="pairs">
            {["My Fleet", "Enemy Waters"].map((label) => (
              <div key={label}>
                <strong>{label}</strong>
                <table className="salvo-print-grid">
                  <thead>
                    <tr>
                      <th />
                      {[1, 2, 3, 4, 5, 6].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {["A", "B", "C", "D", "E", "F"].map((r) => (
                      <tr key={r}>
                        <th>{r}</th>
                        {repeat(6).map((c) => (
                          <td key={c} />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      );
    case "sudoku": {
      const { puzzle } = generateSudoku(seed, "medium");
      return (
        <>
          <p>
            Challenge #{seed}. Fill every row, column, and 3×3 box with the
            digits 1 through 9 without repeats.
          </p>
          <table className="sudoku-print-grid">
            <tbody>
              {repeat(9).map((r) => (
                <tr key={r} className={r === 2 || r === 5 ? "box-b" : undefined}>
                  {repeat(9).map((c) => {
                    const v = puzzle[r * 9 + c];
                    return (
                      <td
                        key={c}
                        className={c === 2 || c === 5 ? "box-r" : undefined}
                      >
                        {v ? v : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    case "nonogram": {
      const { rowClues, colClues } = generateNonogram(seed, 8);
      return (
        <>
          <p>
            Challenge #{seed} (8×8). Shade squares to match each row and column
            run-length clue in order, leaving at least one blank between runs.
          </p>
          <table className="nonogram-print-grid">
            <thead>
              <tr>
                <th className="nono-print-corner" />
                {colClues.map((clues, c) => (
                  <th
                    key={c}
                    className={`nono-print-col${c === 3 ? " box-r" : ""}`}
                  >
                    {clues.map((n, idx) => (
                      <span key={idx}>{n}</span>
                    ))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowClues.map((clues, r) => (
                <tr key={r} className={r === 3 ? "box-b" : undefined}>
                  <th className="nono-print-row">{clues.join(" ")}</th>
                  {repeat(8).map((c) => (
                    <td key={c} className={c === 3 ? "box-r" : undefined} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    case "nummatch": {
      const { rows: startRows } = getPrintableNumMatch(seed);
      const totalRows = Math.max(8, startRows.length + 3);
      return (
        <>
          <p>
            Challenge #{seed}. Cross out pairs of equal digits or digits summing
            to 10 with no active digits between them (row, column, diagonal, or
            line wrap). Write added digits in the blank rows below.
          </p>
          <table className="nummatch-print-grid">
            <tbody>
              {repeat(totalRows).map((r) => (
                <tr key={r}>
                  {repeat(NUMMATCH_COLS).map((c) => (
                    <td key={c}>{startRows[r]?.[c] ?? ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    case "flow": {
      const { size, pairs } = getPrintableFlow(seed, 5);
      const nodeMap = new Map<number, string>();
      for (const p of pairs) {
        nodeMap.set(p.start, p.label);
        nodeMap.set(p.end, p.label);
      }
      return (
        <>
          <p>
            Challenge #{seed} ({size}×{size}). Draw continuous orthogonal paths
            connecting each matching letter pair (A, B, C…) without crossing,
            covering every square.
          </p>
          <table className="flow-print-grid">
            <tbody>
              {repeat(size).map((r) => (
                <tr key={r}>
                  {repeat(size).map((c) => {
                    const lbl = nodeMap.get(r * size + c);
                    return (
                      <td key={c} className={lbl ? "flow-endpoint" : undefined}>
                        {lbl ? <strong>{lbl}</strong> : ""}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
    }
    default:
      return (
        <>
          <p>
            Paper pairs · One player chooses{" "}
            {id === "words"
              ? "a four-letter word"
              : "four digits, repeats allowed"}{" "}
            in secret. Write each guess on the left. On the right mark each
            position ✓ correct, ↑ later or higher, ↓ earlier or lower.
          </p>
          <div className="pairs">
            {["Guess", "Clues"].map((h) => (
              <div key={h}>
                {h}
                <Grid n={4} m={id === "words" ? 8 : 6} />
              </div>
            ))}
          </div>
        </>
      );
  }
}
export function openSheet(id: string, title: string, seed = 1) {
  const modal = document.createElement("dialog");
  modal.className = "paper-dialog";
  modal.setAttribute("aria-label", "Print " + title);
  document.body.append(modal);
  const root = createRoot(modal);
  modal.onclose = () => {
    root.unmount();
    modal.remove();
  };
  root.render(
    <>
      <div className="row">
        <button onClick={() => modal.close()} className="alt">
          Close
        </button>
        <button onClick={() => window.print()}>Print or save PDF</button>
      </div>
      <section className={"sheet sheet-" + id}>
        <div
          className="print-brand"
          dangerouslySetInnerHTML={{ __html: OGS_LOCKUP_SVG }}
        />
        <div className="print-url">opengameshelf.org/{paths[id]}</div>
        <h2>{title}</h2>
        <Content id={id} seed={seed} />
      </section>
    </>,
  );
  modal.showModal();
}
