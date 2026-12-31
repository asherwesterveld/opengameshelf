import { createRoot } from "react-dom/client";
import { Race } from "./Race";
import { rows } from "./App";
import { ORBITS } from "./expansion/orbit";
import { rules } from "./engine/play";
import { paths } from "./pages";
import { puzzles, picker } from "./paperData";
import { OGS_LOCKUP_SVG } from "./brand";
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
