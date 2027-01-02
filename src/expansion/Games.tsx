import { useCallback, useEffect, useRef, useState } from 'react';
import './expansion.css';
import VeilRun, { type VeilSaveData } from './VeilRun';
import OrbitLines, { type OrbitSaveData } from './OrbitLines';
import { orbitLevel } from './orbit';

type Props = {
  id: 'veil' | 'orbit';
  onFinish: () => void;
  level?: number;
  mode?: 'local' | 'solo';
  vsAi?: boolean;
  saved?: VeilSaveData | OrbitSaveData;
  onSave?: (data: VeilSaveData | OrbitSaveData) => void;
  onClearSave?: () => void;
};

function Match({ id, onFinish, level, mode, vsAi, saved, onSave, onClearSave }: Props) {
  const [attempt, setAttempt] = useState(0);
  const notified = useRef(-1);
  const [finished, setFinished] = useState<number | null>(null);
  useEffect(() => {
    if (finished === attempt && notified.current !== attempt) {
      notified.current = attempt;
      onFinish();
    }
  }, [attempt, finished, onFinish]);
  const finish = useCallback(() => setFinished(attempt), [attempt]);
  const replay = useCallback(() => {
    onClearSave?.();
    setAttempt((prev) => prev + 1);
  }, [onClearSave]);

  if (id === 'veil') {
    const veilSaved = attempt === 0 ? (saved as VeilSaveData | undefined) : undefined;
    return (
      <VeilRun
        key={attempt}
        finish={finish}
        replay={replay}
        mode={mode}
        vsAi={vsAi}
        saved={veilSaved}
        onSave={onSave as ((data: VeilSaveData) => void) | undefined}
        onClearSave={onClearSave}
      />
    );
  }

  const orbitSaved = attempt === 0 ? (saved as OrbitSaveData | undefined) : undefined;
  return (
    <OrbitLines
      key={attempt}
      challenge={orbitLevel(orbitSaved?.level ?? level)}
      finish={finish}
      replay={replay}
      saved={orbitSaved}
      onSave={onSave as ((data: OrbitSaveData) => void) | undefined}
      onClearSave={onClearSave}
    />
  );
}

export default function Games({ id, onFinish, level, mode, vsAi, saved, onSave, onClearSave }: Props) {
  const savedLevel = id === 'orbit' ? (saved as OrbitSaveData | undefined)?.level : undefined;
  const challenge = id === 'orbit' ? orbitLevel(savedLevel ?? level).level : undefined;
  return (
    <Match
      key={`${id}:${challenge ?? ''}`}
      id={id}
      level={challenge}
      onFinish={onFinish}
      mode={mode}
      vsAi={vsAi}
      saved={saved}
      onSave={onSave}
      onClearSave={onClearSave}
    />
  );
}
