import { useMemo, useRef, useState } from 'react';
import GameFrame from '../components/GameFrame';
import { shareBase } from '../platform';
import { playTap, playWin } from '../shell/sound';
import { hapticTap } from '../shell/storage';
import { boardColumns, Threads } from './Board';
import { ORBITS, ORBIT_ROWS, newOrbit, markStar, inspectOrbit, checkOrbit } from './orbit';

const letters = ['A', 'B', 'C', 'D'];

type Challenge = Parameters<typeof newOrbit>[0];

export default function OrbitLines({
  challenge,
  finish,
  replay,
}: {
  challenge: Challenge;
  finish: () => void;
  replay: () => void;
}) {
  const [state, setState] = useState(() => newOrbit(challenge));
  const [shareStatus, setShareStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const [sharePending, setSharePending] = useState(false);
  const copyBox = useRef<HTMLTextAreaElement>(null);

  const { level, name, sky, rows, moons } = challenge;
  const { filled, broken, rowCounts, moons: moonCount } = inspectOrbit(state);
  const columns = state.path.length;
  const next = ORBITS.find(({ level: n }) => n === level + 1);
  const wrong = [
    broken.length ? `Jump between columns ${broken.map((c) => `${c}–${c + 1}`).join(', ')}.` : '',
    rowCounts.some((n, row) => n !== rows[row]) ? 'Match the row totals.' : '',
    moonCount !== moons ? 'Match the moon total.' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const shareUrl = `${shareBase()}#orbit${level}`;
  const shareText = `Orbit Lines ${level} · ${name} — solved in ${state.checks} ${state.checks === 1 ? 'check' : 'checks'}!`;
  const sharePayload = `${shareText}\n${shareUrl}`;

  async function shareResult() {
    hapticTap();
    playTap();
    setSharePending(true);
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Orbit Lines', text: shareText, url: shareUrl });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(sharePayload);
        setShareStatus('copied');
      } catch {
        setShareStatus('manual');
      }
    } finally {
      setSharePending(false);
    }
  }

  const menu = useMemo(() => ({ onNewGame: replay }), [replay]);

  const status = (
    <div className="ex-orbit-status">
      <nav className="ex-challenges" aria-label="Orbit Lines challenges">
        {ORBITS.map(({ level: n }) => (
          <a key={n} href={`#orbit${n}`} aria-current={n === level ? 'page' : undefined}>
            {n}
          </a>
        ))}
      </nav>
      <span className="ex-challenge-name">{name}</span>
    </div>
  );

  const statusExtra = (
    <div className="ex-quota" aria-label="Lights placed versus target">
      {ORBIT_ROWS.map((row) => {
        const met = rowCounts[row] === rows[row];
        return (
          <span
            data-met={met}
            data-error={state.checked && !met ? 'true' : undefined}
            key={row}
            aria-label={`Row ${letters[row]}: ${rowCounts[row]} of ${rows[row]}`}
          >
            {letters[row]} <strong>{rowCounts[row]}/{rows[row]}</strong>
          </span>
        );
      })}
      <span
        data-met={moonCount === moons}
        data-error={state.checked && moonCount !== moons ? 'true' : undefined}
        aria-label={`Moons: ${moonCount} of ${moons}`}
      >
        ◐ <strong>{moonCount}/{moons}</strong>
      </span>
    </div>
  );

  const actions = !state.solved ? (
    <>
      <button
        type="button"
        className="alt"
        disabled={filled === 0}
        onClick={() => {
          hapticTap();
          playTap();
          setState((old) =>
            old.path.reduce(
              (current, row, column) => (row === null ? current : markStar(current, row, column)),
              old,
            ),
          );
        }}
      >
        Clear path
      </button>
      <button
        type="button"
        className="cta-primary"
        disabled={filled < columns || state.checked}
        onClick={() => {
          hapticTap();
          const checked = checkOrbit(state);
          setState(checked);
          if (checked.solved) {
            playWin();
            finish();
          } else {
            playTap();
          }
        }}
      >
        Check path
      </button>
    </>
  ) : (
    <>
      <button
        type="button"
        className="cta-primary"
        onClick={shareResult}
        disabled={sharePending}
      >
        Share result
      </button>
      <button
        type="button"
        className="alt"
        onClick={() => {
          hapticTap();
          playTap();
          replay();
        }}
      >
        Replay challenge
      </button>
      {next && (
        <a className="alt" href={`#orbit${next.level}`}>
          Next challenge
        </a>
      )}
    </>
  );

  return (
    <section className="ogs-expansion ogs-orbit" aria-label="Orbit Lines">
      <p className="ex-kicker">Solo logic · constellation atlas</p>
      <h2>Orbit Lines</h2>
      <GameFrame
        status={status}
        statusExtra={statusExtra}
        modeLabel="Solo"
        actions={actions}
        menu={menu}
      >
        <p className="ex-lead">
          Pick one light per column. Stay in the same row or step one row up or down to match the row and moon totals.
        </p>
        <div className="ex-sky">
          <div className="ex-row-labels" aria-hidden="true">
            {letters.map((letter) => (
              <span key={letter}>{letter}</span>
            ))}
          </div>
          <div
            className="ex-board ex-orbit-board"
            style={boardColumns(columns, ORBIT_ROWS.length)}
            data-board="orbit"
            role="group"
            aria-label="Constellation sky"
          >
            <Threads path={state.path} rows={ORBIT_ROWS.length} />
            {ORBIT_ROWS.flatMap((row) =>
              Array.from(sky[row], (kind, column) => {
                const key = `${row}-${column}`;
                if (kind === '.') {
                  return (
                    <span className="ex-cell ex-void" key={key} aria-hidden="true">
                      ·
                    </span>
                  );
                }
                const selected = state.path[column] === row;
                return (
                  <button
                    type="button"
                    key={key}
                    className="ex-cell ex-light"
                    data-kind={kind === 'm' ? 'moon' : 'star'}
                    data-column={column}
                    data-row={row}
                    aria-label={`Row ${letters[row]}, column ${column + 1}, ${kind === 'm' ? 'moon' : 'star'}`}
                    aria-pressed={selected}
                    disabled={state.solved}
                    onClick={() => {
                      hapticTap();
                      playTap();
                      setState((current) => markStar(current, row, column));
                    }}
                  >
                    <span aria-hidden="true">{kind === 'm' ? '◐' : '✦'}</span>
                  </button>
                );
              }),
            )}
          </div>
        </div>
        {!state.solved ? (
          <p className="ex-status-msg" role="status" data-error={state.checked ? 'true' : undefined}>
            {state.checked
              ? wrong
              : `${filled}/${columns} columns filled. Tap a chosen light again to clear it.`}
          </p>
        ) : (
          <div className="ex-result">
            <h3>Constellation complete</h3>
            <p role="status">
              Solved in {state.checks} {state.checks === 1 ? 'check' : 'checks'}.
            </p>
            {shareStatus !== 'ready' && (
              <div className="ex-share">
                <p role="status">
                  {shareStatus === 'copied'
                    ? 'Result copied.'
                    : 'Select and copy your result below.'}
                </p>
                {shareStatus === 'manual' && (
                  <textarea
                    ref={copyBox}
                    rows={3}
                    readOnly
                    aria-label="Result text"
                    value={sharePayload}
                    onFocus={() => copyBox.current?.select()}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </GameFrame>
    </section>
  );
}
