import { useEffect, useRef, useState } from 'react';
import { boardColumns, Threads } from './Board';
import { GATES, LANES, VEIL_LEGS, newVeil, lockRoute, lockTraps, advanceVeil, otherPlayer, type Gate, type Lane, type Signal, type Route, type TrapPair, type Player } from './veil';

const lanes = ['upper', 'center', 'lower'] as const;
const player = (seat: Player) => `Player ${seat + 1}`;
const cellName = (gate: Gate, lane: Lane) => `Gate ${gate + 1}, ${lanes[lane]} lane`;
const same = (a: Signal, b: Signal) => a.gate === b.gate && a.lane === b.lane;
const ghosts = [null, null, null, null];

function VeilBoard({ route = ghosts, signal, traps = [], pick, enabled }: {
  route?: readonly (Lane | null)[];
  signal?: Signal;
  traps?: readonly Signal[];
  pick?: (gate: Gate, lane: Lane) => void;
  enabled?: (gate: Gate, lane: Lane) => boolean;
}) {
  return <>
    <div aria-hidden="true" className="ex-gates" style={boardColumns(GATES.length)}>{GATES.map((gate) => <span key={gate}>Gate {gate + 1}</span>)}</div>
    <div className="ex-board ex-veil-board" data-board="veil" role="group" aria-label="Four gates, three lanes" style={boardColumns(GATES.length)}>
      <Threads path={route} rows={LANES.length} />
      {LANES.flatMap((lane) => GATES.map((gate) => {
        const spot = { gate, lane };
        const isSignal = signal && same(signal, spot);
        const inRoute = route[gate] === lane;
        const hasTrap = traps.some((trap) => same(trap, spot));
        const kind = hasTrap ? (inRoute ? 'hit' : 'trap') : inRoute ? 'route' : isSignal ? 'signal' : undefined;
        const glyph = hasTrap ? '×' : isSignal ? '◎' : inRoute ? '◆' : '·';
        const label = `${cellName(gate, lane)}${isSignal ? ', signal' : ''}${hasTrap && !pick ? ', trap' : ''}${inRoute && !pick ? ', route' : ''}`;
        const props = { 'data-kind': kind, 'data-column': gate, 'data-row': lane, className: 'ex-cell', 'aria-label': label };
        return pick ? <button key={`${lane}-${gate}`} {...props} type="button" aria-pressed={inRoute || hasTrap}
          disabled={!enabled?.(gate, lane)} onClick={() => pick(gate, lane)}>{glyph}</button>
          : <span key={`${lane}-${gate}`} {...props} role="img">{glyph}</span>;
      }))}
    </div>
  </>;
}

function PlanRoute({ seat, commit }: { seat: Player; commit: (route: Route, signal: Signal) => void }) {
  const [path, setPath] = useState<Lane[]>([]);
  const [gate, setGate] = useState<Gate>();
  const [a, b, c, d] = path;
  const complete: Route | null = path.length === 4 ? [a, b, c, d] : null;
  const signal = gate === undefined || !complete ? undefined : { gate, lane: complete[gate] };
  return <>
    <h3>{player(seat)} · plan your route</h3>
    <p>Tap one lane per gate, working left to right. Stay in your lane or move one lane over.</p>
    <VeilBoard route={GATES.map((i) => path[i] ?? null)} signal={signal}
      enabled={(i, lane) => complete ? path[i] === lane : i === path.length && (i === 0 || Math.abs(lane - path[i - 1]) <= 1)}
      pick={(i, lane) => { if (complete) setGate(i); else setPath([...path, lane]); }} />
    <p role="status">{complete ? 'Pick one gate to light (tap it on the board or below). The Watcher sees your lane there, but can’t trap that gate.' : `Choose a lane in gate ${path.length + 1}.`}</p>
    {complete && <div className="ex-actions ex-gate-actions" aria-label="Signal gate">
      {GATES.map((gate) => <button type="button" key={gate} aria-label={`Light gate ${gate + 1}`} aria-pressed={signal?.gate === gate} onClick={() => setGate(gate)}>{gate + 1}</button>)}
    </div>}
    <div className="ex-actions">
      <button type="button" disabled={path.length === 0} onClick={() => { setPath(path.slice(0, -1)); setGate(undefined); }}>Undo lane</button>
      <button type="button" className="ex-primary" disabled={!complete || !signal} onClick={() => { if (complete && signal) commit(complete, signal); }}>Lock route</button>
    </div>
  </>;
}

function PlanTraps({ seat, signal, commit }: { seat: Player; signal: Signal; commit: (traps: TrapPair) => void }) {
  const [traps, setTraps] = useState<Signal[]>([]);
  function pick(gate: Gate, lane: Lane) {
    const spot = { gate, lane };
    const others = traps.filter((trap) => trap.gate !== gate);
    setTraps(traps.some((trap) => same(trap, spot)) ? others : [...others, spot]);
  }
  return <>
    <h3>{player(seat)} · set your traps</h3>
    <p>Signal: gate {signal.gate + 1}, {lanes[signal.lane]} lane.</p>
    <VeilBoard signal={signal} traps={traps} enabled={(gate) => gate !== signal.gate && (traps.length < 2 || traps.some((trap) => trap.gate === gate))} pick={pick} />
    <p role="status">{traps.length}/2 traps set. Pick two different unlit gates. Tap a trap again to remove it.</p>
    <button type="button" className="ex-primary" disabled={traps.length !== 2} onClick={() => { if (traps.length === 2) commit([traps[0], traps[1]]); }}>Lock traps &amp; reveal</button>
  </>;
}

export default function VeilRun({ finish, replay }: { finish: () => void; replay: () => void }) {
  const [state, setState] = useState(newVeil);
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState<("escape" | "hit")[]>([]);
  const curtain = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const watch = otherPlayer(state.runner);
  const handoff = !ready && (state.phase === 'plan' || state.phase === 'watch');
  useEffect(() => { if (handoff && focusNext.current) { curtain.current?.focus(); focusNext.current = false; } }, [handoff]);
  return <section className="ogs-expansion ogs-veil" aria-label="Veil Run">
    <p className="ex-kicker">Local duel · shared device</p>
    <h2>Veil Run</h2>
    <details className="ex-rules"><summary>How to play</summary><p>Play six legs, swapping Runner and Watcher each time. The Runner secretly crosses four gates and lights one gate to give a truthful signal. The Watcher sees only the signal and traps two other gates. An escape earns the Runner 2 points; any hit earns the Watcher 1 point. High score wins; equal scores draw.</p></details>
    <div className="ex-score" aria-label="Match score">
      <span>P1 <strong>{state.scores[0]}</strong></span><span>Leg {state.leg + 1}/{VEIL_LEGS}</span><span>P2 <strong>{state.scores[1]}</strong></span>
    </div>
    <div className="ex-leg-dots" aria-label="Leg outcomes">
      {Array.from({ length: VEIL_LEGS }, (_, k) => (
        <span key={k} className={`ex-leg-dot${history[k] ? " " + history[k] : k === state.leg && state.phase !== 'finished' ? " current" : ""}`} title={`Leg ${k + 1}${history[k] ? ": " + history[k] : ""}`}>{history[k] === "escape" ? "◆" : history[k] === "hit" ? "×" : k + 1}</span>
      ))}
    </div>
    {handoff ? <div className="ex-curtain">
      <span aria-hidden="true" className="ex-seal">◇</span>
      <h3 tabIndex={-1} ref={curtain}>Pass to {player(state.phase === 'plan' ? state.runner : watch)}</h3>
      <p>Only the {state.phase === 'plan' ? 'Runner' : 'Watcher'} should look before continuing.</p>
      <button type="button" className="ex-primary" onClick={() => setReady(true)}>I’m {player(state.phase === 'plan' ? state.runner : watch)}</button>
    </div> : state.phase === 'plan' ? <PlanRoute seat={state.runner} commit={(route, signal) => {
      const next = lockRoute(state, route, signal);
      if (next !== state) { focusNext.current = true; setReady(false); setState(next); }
    }} /> : state.phase === 'watch' ? <PlanTraps seat={watch} signal={state.signal} commit={(traps) => setState(lockTraps(state, traps))} /> : state.phase === 'reveal' ? <>
      <h3>{state.caught ? 'Route intercepted' : 'Runner escaped'}</h3>
      <p role="status">Both players can look. {state.caught ? `${player(watch)} scores 1.` : `${player(state.runner)} scores 2.`} ◆ Route · × Trap · ◎ Signal</p>
      <VeilBoard route={state.route} traps={state.traps} signal={state.signal} />
      <button type="button" className="ex-primary" onClick={() => {
        setHistory((prev) => [...prev, state.caught ? "hit" : "escape"]);
        const next = advanceVeil(state);
        focusNext.current = next.phase === 'plan';
        setReady(false); setState(next);
        if (next.phase === 'finished') finish();
      }}>{state.leg + 1 === VEIL_LEGS ? 'See match result' : 'Next leg'}</button>
    </> : <div className="ex-result">
      <h3>{state.winner === null ? 'Match drawn' : `${player(state.winner)} wins`}</h3>
      <p>Final score: {state.scores[0]}–{state.scores[1]}.</p>
      <button type="button" className="ex-primary" onClick={replay}>Play again</button>
    </div>}
  </section>;
}
