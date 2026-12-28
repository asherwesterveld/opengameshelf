import { useEffect, useRef, useState } from 'react';
import './expansion.css';
import VeilRun from './VeilRun';
import OrbitLines from './OrbitLines';
import { orbitLevel } from './orbit';

type Props = { id: 'veil' | 'orbit'; onFinish: () => void; level?: number };

function Match({ id, onFinish, level }: Props) {
  const [attempt, setAttempt] = useState(0);
  const notified = useRef(-1);
  const [finished, setFinished] = useState<number | null>(null);
  useEffect(() => {
    if (finished === attempt && notified.current !== attempt) {
      notified.current = attempt;
      onFinish();
    }
  }, [attempt, finished, onFinish]);
  const callbacks = { finish: () => setFinished(attempt), replay: () => setAttempt(attempt + 1) };
  return id === 'veil'
    ? <VeilRun key={attempt} {...callbacks} />
    : <OrbitLines key={attempt} challenge={orbitLevel(level)} {...callbacks} />;
}

export default function Games({ id, onFinish, level }: Props) {
  const challenge = id === 'orbit' ? orbitLevel(level).level : undefined;
  return <Match key={`${id}:${challenge ?? ''}`} id={id} level={challenge} onFinish={onFinish} />;
}
