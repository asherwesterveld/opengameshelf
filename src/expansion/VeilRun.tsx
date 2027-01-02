import { useEffect, useMemo, useRef, useState } from 'react';
import GameFrame from '../components/GameFrame';
import { playTap, playWin } from '../shell/sound';
import { hapticTap } from '../shell/storage';
import { boardColumns, Threads } from './Board';
import {
  GATES,
  LANES,
  VEIL_LEGS,
  newVeil,
  lockRoute,
  lockTraps,
  advanceVeil,
  otherPlayer,
  type Gate,
  type Lane,
  type Signal,
  type Route,
  type Player,
} from './veil';

const lanes = ['upper', 'center', 'lower'] as const;
const player = (seat: Player) => `Player ${seat + 1}`;
const cellName = (gate: Gate, lane: Lane) => `Gate ${gate + 1}, ${lanes[lane]} lane`;
const same = (a: Signal, b: Signal) => a.gate === b.gate && a.lane === b.lane;
const ghosts = [null, null, null, null];

function VeilBoard({
  route = ghosts,
  signal,
  traps = [],
  pick,
  enabled,
}: {
  route?: readonly (Lane | null)[];
  signal?: Signal;
  traps?: readonly Signal[];
  pick?: (gate: Gate, lane: Lane) => void;
  enabled?: (gate: Gate, lane: Lane) => boolean;
}) {
  return (
    <div className="ex-veil-stage">
      <div aria-hidden="true" className="ex-gates" style={boardColumns(GATES.length)}>
        {GATES.map((gate) => (
          <span key={gate}>Gate {gate + 1}</span>
        ))}
      </div>
      <div
        className="ex-board ex-veil-board"
        data-board="veil"
        role="group"
        aria-label="Four gates, three lanes"
        style={boardColumns(GATES.length, LANES.length)}
      >
        <Threads path={route} rows={LANES.length} />
        {LANES.flatMap((lane) =>
          GATES.map((gate) => {
            const spot = { gate, lane };
            const isSignal = signal && same(signal, spot);
            const inRoute = route[gate] === lane;
            const hasTrap = traps.some((trap) => same(trap, spot));
            const kind = hasTrap
              ? inRoute
                ? 'hit'
                : 'trap'
              : inRoute
                ? 'route'
                : isSignal
                  ? 'signal'
                  : undefined;
            const glyph = hasTrap ? '×' : isSignal ? '◎' : inRoute ? '◆' : '·';
            const label = `${cellName(gate, lane)}${isSignal ? ', signal' : ''}${
              hasTrap && !pick ? ', trap' : ''
            }${inRoute && !pick ? ', route' : ''}`;
            const props = {
              'data-kind': kind,
              'data-column': gate,
              'data-row': lane,
              className: 'ex-cell',
              'aria-label': label,
            };
            return pick ? (
              <button
                key={`${lane}-${gate}`}
                {...props}
                type="button"
                aria-pressed={inRoute || hasTrap}
                disabled={!enabled?.(gate, lane)}
                onClick={() => pick(gate, lane)}
              >
                {glyph}
              </button>
            ) : (
              <span key={`${lane}-${gate}`} {...props} role="img">
                {glyph}
              </span>
            );
          }),
        )}
      </div>
    </div>
  );
}

export default function VeilRun({ finish, replay }: { finish: () => void; replay: () => void }) {
  const [state, setState] = useState(newVeil);
  const [ready, setReady] = useState(false);
  const [history, setHistory] = useState<('escape' | 'hit')[]>([]);
  const [routePath, setRoutePath] = useState<Lane[]>([]);
  const [signalGate, setSignalGate] = useState<Gate>();
  const [traps, setTraps] = useState<Signal[]>([]);
  const curtain = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);

  const watch = otherPlayer(state.runner);
  const handoff = !ready && (state.phase === 'plan' || state.phase === 'watch');
  const handoffSeat = state.phase === 'plan' ? state.runner : watch;
  const activeSeat =
    state.phase === 'plan' ? state.runner : state.phase === 'watch' ? watch : null;

  useEffect(() => {
    if (handoff && focusNext.current) {
      curtain.current?.focus();
      focusNext.current = false;
    }
  }, [handoff]);

  const menu = useMemo(() => ({ onNewGame: replay }), [replay]);

  const [a, b, c, d] = routePath;
  const completeRoute: Route | null = routePath.length === 4 ? [a, b, c, d] : null;
  const pendingSignal =
    signalGate === undefined || !completeRoute
      ? undefined
      : { gate: signalGate, lane: completeRoute[signalGate] };

  function toggleTrap(gate: Gate, lane: Lane) {
    hapticTap();
    playTap();
    const spot = { gate, lane };
    const others = traps.filter((trap) => trap.gate !== gate);
    setTraps(traps.some((trap) => same(trap, spot)) ? others : [...others, spot]);
  }

  const status = (
    <div className="ex-score" aria-label="Match score">
      <span className={activeSeat === 0 ? 'active' : undefined}>
        P1 <strong>{state.scores[0]}</strong>
      </span>
      <span className="ex-score-leg">
        Leg {state.leg + 1}/{VEIL_LEGS}
      </span>
      <span className={activeSeat === 1 ? 'active' : undefined}>
        P2 <strong>{state.scores[1]}</strong>
      </span>
    </div>
  );

  const statusExtra = (
    <div className="ex-leg-dots" aria-label="Leg outcomes">
      {Array.from({ length: VEIL_LEGS }, (_, k) => (
        <span
          key={k}
          className={`ex-leg-dot${
            history[k]
              ? ' ' + history[k]
              : k === state.leg && state.phase !== 'finished'
                ? ' current'
                : ''
          }`}
          title={`Leg ${k + 1}${history[k] ? ': ' + history[k] : ''}`}
        >
          {history[k] === 'escape' ? '◆' : history[k] === 'hit' ? '×' : k + 1}
        </span>
      ))}
    </div>
  );

  let actions: React.ReactNode = null;
  if (handoff) {
    actions = (
      <button
        type="button"
        className="cta-primary"
        onClick={() => {
          hapticTap();
          playTap();
          setReady(true);
        }}
      >
        I’m {player(handoffSeat)}
      </button>
    );
  } else if (state.phase === 'plan') {
    actions = (
      <>
        <button
          type="button"
          className="alt"
          disabled={routePath.length === 0}
          onClick={() => {
            hapticTap();
            playTap();
            setRoutePath((prev) => prev.slice(0, -1));
            setSignalGate(undefined);
          }}
        >
          Undo lane
        </button>
        <button
          type="button"
          className="cta-primary"
          disabled={!completeRoute || !pendingSignal}
          onClick={() => {
            if (!completeRoute || !pendingSignal) return;
            const next = lockRoute(state, completeRoute, pendingSignal);
            if (next !== state) {
              hapticTap();
              playTap();
              focusNext.current = true;
              setRoutePath([]);
              setSignalGate(undefined);
              setTraps([]);
              setReady(false);
              setState(next);
            }
          }}
        >
          Lock route
        </button>
      </>
    );
  } else if (state.phase === 'watch') {
    actions = (
      <button
        type="button"
        className="cta-primary"
        disabled={traps.length !== 2}
        onClick={() => {
          if (traps.length !== 2) return;
          hapticTap();
          playTap();
          const next = lockTraps(state, [traps[0], traps[1]]);
          setTraps([]);
          setState(next);
        }}
      >
        Lock traps &amp; reveal
      </button>
    );
  } else if (state.phase === 'reveal') {
    actions = (
      <button
        type="button"
        className="cta-primary"
        onClick={() => {
          hapticTap();
          setHistory((prev) => [...prev, state.caught ? 'hit' : 'escape']);
          const next = advanceVeil(state);
          focusNext.current = next.phase === 'plan';
          setRoutePath([]);
          setSignalGate(undefined);
          setTraps([]);
          setReady(false);
          setState(next);
          if (next.phase === 'finished') {
            playWin();
            finish();
          } else {
            playTap();
          }
        }}
      >
        {state.leg + 1 === VEIL_LEGS ? 'See match result' : 'Next leg'}
      </button>
    );
  } else if (state.phase === 'finished') {
    actions = (
      <button
        type="button"
        className="cta-primary"
        onClick={() => {
          hapticTap();
          playTap();
          replay();
        }}
      >
        Play again
      </button>
    );
  }

  return (
    <section className="ogs-expansion ogs-veil" aria-label="Veil Run">
      <p className="ex-kicker">Local duel · shared device</p>
      <h2>Veil Run</h2>
      <GameFrame
        status={status}
        statusExtra={statusExtra}
        modeLabel="Pass & play"
        actions={actions}
        menu={menu}
        adoptSlots
      >
        <details className="ex-rules rules-disclosure">
          <summary>How to play</summary>
          <p>
            Play six legs, swapping Runner and Watcher each time. The Runner secretly crosses four
            gates and lights one gate to give a truthful signal. The Watcher sees only the signal
            and traps two other gates. An escape earns the Runner 2 points; any hit earns the
            Watcher 1 point. High score wins; equal scores draw.
          </p>
        </details>

        {handoff ? (
          <div className="ex-curtain">
            <span aria-hidden="true" className="ex-seal">
              ◇
            </span>
            <h3 tabIndex={-1} ref={curtain}>
              Pass to {player(handoffSeat)}
            </h3>
            <p>Only the {state.phase === 'plan' ? 'Runner' : 'Watcher'} should look before continuing.</p>
          </div>
        ) : state.phase === 'plan' ? (
          <>
            <div className="ex-phase-head">
              <h3>{player(state.runner)} · plan your route</h3>
              <p className="ex-lead">
                Tap one lane per gate, working left to right. Stay in your lane or move one lane
                over.
              </p>
            </div>
            <VeilBoard
              route={GATES.map((i) => routePath[i] ?? null)}
              signal={pendingSignal}
              enabled={(i, lane) =>
                completeRoute
                  ? routePath[i] === lane
                  : i === routePath.length && (i === 0 || Math.abs(lane - routePath[i - 1]) <= 1)
              }
              pick={(i, lane) => {
                hapticTap();
                playTap();
                if (completeRoute) setSignalGate(i);
                else setRoutePath([...routePath, lane]);
              }}
            />
            <p className="ex-status-msg" role="status">
              {completeRoute
                ? 'Pick one gate to light (tap it on the board or below). The Watcher sees your lane there, but can’t trap that gate.'
                : `Choose a lane in gate ${routePath.length + 1}.`}
            </p>
            {completeRoute && (
              <div className="ex-actions ex-gate-actions" aria-label="Signal gate">
                {GATES.map((gate) => (
                  <button
                    type="button"
                    key={gate}
                    aria-label={`Light gate ${gate + 1}`}
                    aria-pressed={pendingSignal?.gate === gate}
                    onClick={() => {
                      hapticTap();
                      playTap();
                      setSignalGate(gate);
                    }}
                  >
                    {gate + 1}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : state.phase === 'watch' ? (
          <>
            <div className="ex-phase-head">
              <h3>{player(watch)} · set your traps</h3>
              <p className="ex-lead">
                Signal: gate {state.signal.gate + 1}, {lanes[state.signal.lane]} lane.
              </p>
            </div>
            <VeilBoard
              signal={state.signal}
              traps={traps}
              enabled={(gate) =>
                gate !== state.signal.gate &&
                (traps.length < 2 || traps.some((trap) => trap.gate === gate))
              }
              pick={toggleTrap}
            />
            <p className="ex-status-msg" role="status">
              {traps.length}/2 traps set. Pick two different unlit gates. Tap a trap again to remove
              it.
            </p>
          </>
        ) : state.phase === 'reveal' ? (
          <>
            <div className="ex-phase-head">
              <h3>{state.caught ? 'Route intercepted' : 'Runner escaped'}</h3>
              <p className="ex-status-msg" role="status">
                Both players can look.{' '}
                {state.caught ? `${player(watch)} scores 1.` : `${player(state.runner)} scores 2.`}{' '}
                ◆ Route · × Trap · ◎ Signal
              </p>
            </div>
            <VeilBoard route={state.route} traps={state.traps} signal={state.signal} />
          </>
        ) : (
          <div className="ex-result">
            <h3>{state.winner === null ? 'Match drawn' : `${player(state.winner)} wins`}</h3>
            <p>
              Final score: {state.scores[0]}–{state.scores[1]}.
            </p>
          </div>
        )}
      </GameFrame>
    </section>
  );
}
