import { useState, type CSSProperties } from "react";
import { Die } from "../Race";
import { classicRows, jumps, match } from "../engine/games";
import { center } from "../engine/race";
import { replayChess, statusDescription } from "../games/chess/engine";
import { applyLog as applyConnect4, COLS, ROWS } from "../games/connect4/engine";
import { BOARD_SIZE, replayCornerstone } from "../games/cornerstone/engine";
import { replay as replayTriplet } from "../shelf/triplet";
import type { CastGameSnapshot, CastMessage } from "./protocol";

const SEAT_COLORS = ["#f6bc48", "#58c7d2", "#f58c89", "#bb9cf6"];
const CS_COLORS = ["#6cc5c0", "#f6bc48", "#eb7c7a", "#b79ff2"];

const CHESS_GLYPHS: Record<string, string> = {
  wk: "♔",
  wq: "♕",
  wr: "♖",
  wb: "♗",
  wn: "♘",
  wp: "♙",
  bk: "♚",
  bq: "♛",
  br: "♜",
  bb: "♝",
  bn: "♞",
  bp: "♟",
};

const RACE_ROUTES = Object.entries(jumps).map(([k, to]) => {
  const from = Number(k);
  const [x1, y1] = center(from);
  const [x2, y2] = center(to);
  return { from, to, x1, y1, x2, y2, up: to > from };
});

function seatName(i: number, seats: number, vsAi?: boolean): string {
  if (!vsAi) return `Player ${i + 1}`;
  if (i === 0) return "You";
  return seats === 2 ? "Bot" : `Bot ${i}`;
}

function ConnBadge({ status }: { status: string }) {
  const dotCls =
    status === "Connected"
      ? "rc-dot"
      : /wait|connect/i.test(status)
        ? "rc-dot wait"
        : "rc-dot off";
  return (
    <span className="rc-conn-badge">
      <span className={dotCls} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

function HighFiveBoard({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "dice" }>;
}) {
  const state = match("dice", s.log, s.seats);
  const activeSeat = state.turn % s.seats;
  const hand = s.hand;
  const dice = hand?.dice ?? [];
  const held = hand?.held ?? [];
  const upperRows = classicRows.slice(0, 6);
  const lowerRows = classicRows.slice(6);

  const renderRow = (label: string, idx: number) => (
    <div key={idx} className="rc-hv-row">
      <span>{label.split(" · ")[0]}</span>
      {Array.from({ length: s.seats }, (_, seat) => (
        <span
          key={seat}
          className={`rc-hv-cell${!state.done && seat === activeSeat ? " active-col" : ""}`}
        >
          {idx in state.cards[seat] ? state.cards[seat][idx] : "–"}
        </span>
      ))}
    </div>
  );

  const headerRow = (title: string) => (
    <div className="rc-hv-row head">
      <span>{title}</span>
      {Array.from({ length: s.seats }, (_, seat) => (
        <span
          key={seat}
          className={`rc-hv-cell${!state.done && seat === activeSeat ? " active-col" : ""}`}
        >
          {s.vsAi ? (seat === 0 ? "Y" : `B${seat}`) : `P${seat + 1}`}
        </span>
      ))}
    </div>
  );

  return (
    <div
      className="rc-dice-layout"
      style={{ "--rc-seats": s.seats } as CSSProperties}
    >
      <div className="rc-hv-grid">
        <div className="rc-hv-col">
          {headerRow("Upper")}
          {upperRows.map((label, i) => renderRow(label, i))}
          <div className="rc-hv-row head">
            <span>Bonus +35</span>
            {Array.from({ length: s.seats }, (_, seat) => (
              <span key={seat} className="rc-hv-cell">
                {state.upperTotals[seat] >= 63
                  ? "+35"
                  : `${state.upperTotals[seat]}/63`}
              </span>
            ))}
          </div>
        </div>
        <div className="rc-hv-col">
          {headerRow("Lower")}
          {lowerRows.map((label, i) => renderRow(label, i + 6))}
        </div>
      </div>

      <div className="rc-dice-panel">
        <div className="rc-dice-tray">
          {Array.from({ length: 5 }, (_, i) => {
            const val = dice[i];
            return (
              <div
                key={i}
                className={`rc-die-slot${held[i] ? " held" : ""}`}
              >
                {val ? <Die n={val} /> : <span className="rc-die-q">?</span>}
              </div>
            );
          })}
        </div>
        {Array.from({ length: s.seats }, (_, seat) => (
          <div
            key={seat}
            className={`rc-score-card${!state.done && seat === activeSeat ? " active" : ""}`}
          >
            <span className="rc-score-label">
              <span
                className="rc-seat-swatch"
                style={{ background: SEAT_COLORS[seat] }}
              />
              {seatName(seat, s.seats, s.vsAi)}
            </span>
            <span className="rc-score-val">{state.totals[seat]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RaceBoard({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "race" }>;
}) {
  const state = match("race", s.log, s.seats);
  const activeSeat = state.turn % s.seats;

  return (
    <>
      <div className="rc-square-board">
        <svg className="rc-race-svg" viewBox="0 0 600 600">
          {Array.from({ length: 36 }, (_, idx) => {
            const num = idx + 1;
            const [cx, cy] = center(num);
            const x = cx - 50;
            const y = cy - 50;
            const alt = ((Math.floor(idx / 6) + (idx % 6)) & 1) === 0;
            return (
              <g key={num}>
                <rect
                  x={x}
                  y={y}
                  width={100}
                  height={100}
                  fill={num === 36 ? "#423a23" : alt ? "#2d3530" : "#242a26"}
                  stroke="#3a433d"
                  strokeWidth={2}
                />
                <text
                  x={x + 12}
                  y={y + 26}
                  fill={num === 36 ? "#f6bc48" : "#9aa49e"}
                  fontSize={20}
                  fontWeight={700}
                >
                  {num}
                </text>
              </g>
            );
          })}
          {RACE_ROUTES.map((r) => (
            <line
              key={r.from}
              x1={r.x1}
              y1={r.y1}
              x2={r.x2}
              y2={r.y2}
              stroke={r.up ? "#67c48c" : "#e36d59"}
              strokeWidth={r.up ? 10 : 12}
              strokeDasharray={r.up ? "10 8" : undefined}
              strokeLinecap="round"
              opacity={0.78}
            />
          ))}
          {state.totals.map((pos, seat) => {
            if (pos <= 0) return null;
            const [cx, cy] = center(pos);
            const ox = (seat % 2 === 0 ? -18 : 18) + (s.seats > 2 ? 0 : 0);
            const oy = seat < 2 ? -6 : 22;
            return (
              <circle
                key={seat}
                cx={cx + ox}
                cy={cy + oy}
                r={17}
                fill={SEAT_COLORS[seat]}
                stroke="#191c1b"
                strokeWidth={4}
              />
            );
          })}
        </svg>
      </div>
      <div className="rc-sidebar">
        {Array.from({ length: s.seats }, (_, seat) => (
          <div
            key={seat}
            className={`rc-score-card${!state.done && seat === activeSeat ? " active" : ""}`}
          >
            <span className="rc-score-label">
              <span
                className="rc-seat-swatch"
                style={{ background: SEAT_COLORS[seat] }}
              />
              {seatName(seat, s.seats, s.vsAi)}
            </span>
            <span className="rc-score-val">{state.totals[seat]}/36</span>
          </div>
        ))}
      </div>
    </>
  );
}

function ChessBoard({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "chess" }>;
}) {
  const state = replayChess(s.moves);
  return (
    <>
      <div className="rc-square-board rc-chess-board">
        {state.board.map((piece, sq) => {
          const r = sq >> 3;
          const c = sq & 7;
          const isLight = (r + c) % 2 === 0;
          const isLast =
            state.lastMove &&
            (state.lastMove.from === sq || state.lastMove.to === sq);
          return (
            <div
              key={sq}
              className={`rc-chess-sq ${isLight ? "light" : "dark"}${isLast ? " last" : ""}`}
            >
              {piece ? (
                <span className={`rc-chess-piece ${piece.color}`}>
                  {CHESS_GLYPHS[piece.color + piece.type]}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="rc-sidebar">
        <div
          className={`rc-score-card${state.status === "active" && state.turn === "w" ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#fffdf8" }} />
            {s.vsAi ? "You (White)" : "White"}
          </span>
          <span className="rc-score-val">
            {state.capturedByWhite.length} cap
          </span>
        </div>
        <div
          className={`rc-score-card${state.status === "active" && state.turn === "b" ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#2c312e" }} />
            {s.vsAi ? "Bot (Black)" : "Black"}
          </span>
          <span className="rc-score-val">
            {state.capturedByBlack.length} cap
          </span>
        </div>
        <div className="rc-score-card">
          <span className="rc-score-label">Moves</span>
          <span className="rc-score-val">{s.moves.length}</span>
        </div>
      </div>
    </>
  );
}

function Connect4Board({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "connect4" }>;
}) {
  const state = applyConnect4(s.log);
  const winSet = new Set(state.winLine || []);
  return (
    <>
      <div className="rc-c4-board">
        {Array.from({ length: ROWS * COLS }, (_, idx) => {
          const val = state.board[idx];
          const cls =
            val === 1 ? "p1" : val === 2 ? "p2" : "";
          return (
            <div
              key={idx}
              className={`rc-c4-cell ${cls}${winSet.has(idx) ? " win" : ""}`}
            />
          );
        })}
      </div>
      <div className="rc-sidebar">
        <div
          className={`rc-score-card${!state.done && state.turn === 1 ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#eb7c7a" }} />
            {s.vsAi ? "You" : "Player 1"}
          </span>
        </div>
        <div
          className={`rc-score-card${!state.done && state.turn === 2 ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#f6bc48" }} />
            {s.vsAi ? "Bot" : "Player 2"}
          </span>
        </div>
        <div className="rc-score-card">
          <span className="rc-score-label">Discs</span>
          <span className="rc-score-val">{state.moves}</span>
        </div>
      </div>
    </>
  );
}

function CornerstoneBoard({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "cornerstone" }>;
}) {
  const state = replayCornerstone(s.seats, s.moves);
  return (
    <>
      <div className="rc-square-board rc-cs-board">
        {Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, idx) => {
          const occ = state.board[idx];
          return (
            <div
              key={idx}
              className={`rc-cs-cell${occ >= 0 ? ` s${occ}` : ""}`}
            />
          );
        })}
      </div>
      <div className="rc-sidebar">
        {Array.from({ length: s.seats }, (_, seat) => (
          <div
            key={seat}
            className={`rc-score-card${!state.done && seat === state.turn ? " active" : ""}`}
          >
            <span className="rc-score-label">
              <span
                className="rc-seat-swatch"
                style={{ background: CS_COLORS[seat] }}
              />
              {seatName(seat, s.seats, s.vsAi)}
            </span>
            <span className="rc-score-val">{state.scores[seat]}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function TripletBoard({
  s,
}: {
  s: Extract<CastGameSnapshot, { kind: "triplet" }>;
}) {
  const state = replayTriplet(s.log);
  const winSet = new Set(state.line);
  return (
    <>
      <div className="rc-square-board rc-tri-board">
        {state.board.map((mark, idx) => (
          <div
            key={idx}
            className={`rc-tri-cell${mark === "◆" ? " mark-d" : mark === "○" ? " mark-o" : ""}${winSet.has(idx) ? " win" : ""}`}
          >
            {mark}
          </div>
        ))}
      </div>
      <div className="rc-sidebar">
        <div
          className={`rc-score-card${!state.result && s.log.length % 2 === 0 ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#f6bc48" }} />
            ◆ {s.vsAi ? "You" : "Player 1"}
          </span>
        </div>
        <div
          className={`rc-score-card${!state.result && s.log.length % 2 === 1 ? " active" : ""}`}
        >
          <span className="rc-score-label">
            <span className="rc-seat-swatch" style={{ background: "#6cc5c0" }} />
            ○ {s.vsAi ? "Bot" : "Player 2"}
          </span>
        </div>
      </div>
    </>
  );
}

function snapshotStatus(s: CastGameSnapshot): string {
  try {
    if (s.kind === "dice") {
      const st = match("dice", s.log, s.seats);
      if (st.done) return "Final scores";
      return `${seatName(st.turn % s.seats, s.seats, s.vsAi)}'s turn`;
    }
    if (s.kind === "race") {
      const st = match("race", s.log, s.seats);
      if (st.done) return "Finish!";
      return `${seatName(st.turn % s.seats, s.seats, s.vsAi)}'s turn`;
    }
    if (s.kind === "chess") {
      return statusDescription(replayChess(s.moves));
    }
    if (s.kind === "connect4") {
      const st = applyConnect4(s.log);
      if (st.winner) return `${seatName(st.winner - 1, 2, s.vsAi)} wins!`;
      if (st.draw) return "Draw";
      return `${seatName(st.turn - 1, 2, s.vsAi)}'s turn`;
    }
    if (s.kind === "cornerstone") {
      const st = replayCornerstone(s.seats, s.moves);
      if (st.done) return "Game over";
      return `${seatName(st.turn, s.seats, s.vsAi)}'s turn`;
    }
    if (s.kind === "triplet") {
      const st = replayTriplet(s.log);
      if (st.result) return st.result;
      return `${s.log.length % 2 === 0 ? "◆" : "○"}'s turn`;
    }
    return s.status;
  } catch {
    return "Live";
  }
}

export function ReceiverBoard({
  message,
  connectionStatus,
}: {
  message: CastMessage;
  connectionStatus: string;
}) {
  const [preferTabletop, setPreferTabletop] = useState(false);

  if (message.type === "interactive" && !preferTabletop) {
    return (
      <div className="rc-interactive" data-palette={message.palette}>
        <iframe
          src={message.url}
          title={message.title}
          allow="fullscreen"
        />
        <button
          type="button"
          className="rc-interactive-pill"
          onClick={() => setPreferTabletop(true)}
        >
          Display info
        </button>
      </div>
    );
  }

  if (message.type !== "snapshot") {
    return (
      <div className="rc-shell">
        <div className="rc-header">
          <div />
          <ConnBadge status={connectionStatus} />
        </div>
        <div className="rc-idle">
          <img
            src="/ogs-mark.svg"
            alt="Open Game Shelf"
            className="rc-idle-mark"
          />
          <h1>Open Game Shelf</h1>
          <p>
            {message.type === "interactive"
              ? `Touchscreen session active for ${message.title}`
              : "Start a game on your phone to cast it here."}
          </p>
          {message.type === "interactive" ? (
            <button
              type="button"
              className="rc-status-pill"
              onClick={() => setPreferTabletop(false)}
            >
              Return to {message.title}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const s = message.state;
  const status = snapshotStatus(s);

  return (
    <div className="rc-shell" data-palette={s.palette}>
      <header className="rc-header">
        <div className="rc-title-group">
          <h1 className="rc-title">{s.title}</h1>
          <span className="rc-status-pill">{status}</span>
        </div>
        <ConnBadge status={connectionStatus} />
      </header>
      <main className="rc-main">
        {s.kind === "dice" ? (
          <HighFiveBoard s={s} />
        ) : s.kind === "race" ? (
          <RaceBoard s={s} />
        ) : s.kind === "chess" ? (
          <ChessBoard s={s} />
        ) : s.kind === "connect4" ? (
          <Connect4Board s={s} />
        ) : s.kind === "cornerstone" ? (
          <CornerstoneBoard s={s} />
        ) : s.kind === "triplet" ? (
          <TripletBoard s={s} />
        ) : (
          <div className="rc-generic">
            <h2>{s.title}</h2>
            <p>{s.status}</p>
            {s.subtitle ? (
              <div style={{ color: "var(--rc-muted)", fontSize: "20px" }}>
                {s.subtitle}
              </div>
            ) : null}
            {s.scores?.length ? (
              <div className="rc-generic-scores">
                {s.scores.map((item, i) => (
                  <div
                    key={i}
                    className={`rc-score-card${item.active ? " active" : ""}`}
                  >
                    <span className="rc-score-label">{item.label}</span>
                    <span className="rc-score-val">{item.value}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
}
