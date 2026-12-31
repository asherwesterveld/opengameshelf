import { useRef, useState } from 'react';
import { shareBase } from '../platform';
import { boardColumns, Threads } from './Board';
import { ORBITS, ORBIT_ROWS, newOrbit, markStar, inspectOrbit, checkOrbit } from './orbit';

const letters = ['A', 'B', 'C', 'D'];

function ShareOrbit({ title, checks, level }: { title: string; checks: number; level: number }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready');
  const [pending, setPending] = useState(false);
  const copyBox = useRef<HTMLTextAreaElement>(null);
  const url = `${shareBase()}#orbit${level}`;
  const text = `Orbit Lines ${level} · ${title} — solved in ${checks} ${checks === 1 ? 'check' : 'checks'}!`;
  const payload = `${text}\n${url}`;
  async function share() {
    setPending(true);
    try {
      if (navigator.share) {
        try { await navigator.share({ title: 'Orbit Lines', text, url }); return; }
        catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(payload); setStatus('copied'); }
      catch { setStatus('manual'); }
    } finally {
      setPending(false);
    }
  }
  return <>
    <button type="button" className="ex-primary" onClick={share} disabled={pending}>Share result</button>
    {status !== 'ready' && <div className="ex-share">
      <p role="status">{status === 'copied' ? 'Result copied.' : 'Select and copy your result below.'}</p>
      {status === 'manual' && <textarea ref={copyBox} rows={3} readOnly aria-label="Result text" value={payload} onFocus={() => copyBox.current?.select()} />}
    </div>}
  </>;
}

type Challenge = Parameters<typeof newOrbit>[0];
export default function OrbitLines({ challenge, finish, replay }: { challenge: Challenge; finish: () => void; replay: () => void }) {
  const [state, setState] = useState(() => newOrbit(challenge));
  const { level, name, sky, rows, moons } = challenge;
  const { filled, broken, rowCounts, moons: moonCount } = inspectOrbit(state);
  const columns = state.path.length;
  const next = ORBITS.find(({ level: n }) => n === level + 1);
  const wrong = [
    broken.length ? `Jump between columns ${broken.map((c) => `${c}–${c + 1}`).join(', ')}.` : '',
    rowCounts.some((n, row) => n !== rows[row]) ? 'Match the row totals.' : '',
    moonCount !== moons ? 'Match the moon total.' : '',
  ].filter(Boolean).join(' ');
  return <section className="ogs-expansion ogs-orbit" aria-label="Orbit Lines">
    <p className="ex-kicker">Solo logic · constellation atlas</p>
    <h2>Orbit Lines</h2>
    <nav className="ex-challenges" aria-label="Orbit Lines challenges">
      {ORBITS.map(({ level: n }) => <a key={n} href={`#orbit${n}`} aria-current={n === level ? 'page' : undefined}>{n}</a>)}
    </nav>
    <h3>{name}</h3>
    <p>Pick one light per column. Links can stay in the same row or move one row up or down. Match the row totals and moon total.</p>
    <div className="ex-sky">
      <div className="ex-row-labels" aria-hidden="true">{letters.map((letter) => <span key={letter}>{letter}</span>)}</div>
      <div className="ex-board ex-orbit-board" style={boardColumns(columns)} data-board="orbit" role="group" aria-label="Constellation sky">
        <Threads path={state.path} rows={ORBIT_ROWS.length} />
        {ORBIT_ROWS.flatMap((row) => Array.from(sky[row], (kind, column) => {
          const key = `${row}-${column}`;
          if (kind === '.') return <span className="ex-cell ex-void" key={key} aria-hidden="true">·</span>;
          const selected = state.path[column] === row;
          return <button type="button" key={key} className="ex-cell ex-light" data-kind={kind === 'm' ? 'moon' : 'star'}
            data-column={column} data-row={row} aria-label={`Row ${letters[row]}, column ${column + 1}, ${kind === 'm' ? 'moon' : 'star'}`} aria-pressed={selected}
            disabled={state.solved} onClick={() => setState((current) => markStar(current, row, column))}>
            <span aria-hidden="true">{kind === 'm' ? '◐' : '✦'}</span>
          </button>;
        }))}
      </div>
    </div>
    <div className="ex-quota" aria-label="Lights placed versus target">
      {ORBIT_ROWS.map((row) => {
        const met = rowCounts[row] === rows[row];
        return <span data-met={met} data-error={state.checked && !met ? "true" : undefined} key={row} aria-label={`Row ${letters[row]}: ${rowCounts[row]} of ${rows[row]}`}>{letters[row]} <strong>{rowCounts[row]}/{rows[row]}</strong></span>;
      })}
      <span data-met={moonCount === moons} data-error={state.checked && moonCount !== moons ? "true" : undefined} aria-label={`Moons: ${moonCount} of ${moons}`}>◐ <strong>{moonCount}/{moons}</strong></span>
    </div>
    {!state.solved ? <>
      <p role="status">{state.checked ? wrong : `${filled}/${columns} columns filled. Tap a chosen light again to clear it.`}</p>
      <div className="ex-actions">
        <button type="button" disabled={filled === 0} onClick={() => setState((old) => old.path.reduce((current, row, column) => row === null ? current : markStar(current, row, column), old))}>Clear path</button>
        <button type="button" className="ex-primary" disabled={filled < columns || state.checked} onClick={() => {
          const next = checkOrbit(state);
          setState(next);
          if (next.solved) finish();
        }}>Check path</button>
      </div>
    </> : <div className="ex-result">
      <h3>Constellation complete</h3>
      <p role="status">Solved in {state.checks} {state.checks === 1 ? 'check' : 'checks'}.</p>
      <div className="ex-actions ex-result-actions">
        <ShareOrbit title={name} checks={state.checks} level={level} />
        <button type="button" onClick={replay}>Replay challenge</button>
        {next && <a href={`#orbit${next.level}`}>Next challenge</a>}
      </div>
    </div>}
  </section>;
}
