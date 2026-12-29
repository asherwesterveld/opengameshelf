import { useEffect, useRef, useState } from 'react';
import { native } from '../platform';

type Progress = { completed: number; total: number };
type PackStatus = Progress & { type: 'status'; bytes: number; ready: boolean };
type PackMessage = PackStatus | (Progress & { type: 'progress' }) | { type: 'error' };

function requestPack(
  worker: ServiceWorker,
  type: 'carjam-pack-status' | 'carjam-pack-download',
  onProgress?: (progress: Progress) => void,
): Promise<PackStatus> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    let timer: number;
    const close = () => {
      window.clearTimeout(timer);
      channel.port1.close();
    };
    const fail = () => {
      close();
      reject(new Error('Offline storage did not complete the request'));
    };
    const armTimeout = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(fail, onProgress ? 120_000 : 10_000);
    };
    channel.port1.onmessage = ({ data }: MessageEvent<PackMessage>) => {
      if (data.type === 'progress') {
        armTimeout();
        onProgress?.(data);
      } else if (data.type === 'status') {
        close();
        resolve(data);
      } else {
        fail();
      }
    };
    channel.port1.onmessageerror = fail;
    armTimeout();
    try {
      worker.postMessage({ type }, [channel.port2]);
    } catch {
      fail();
    }
  });
}

function WebOfflinePack() {
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const downloading = useRef(false);

  useEffect(() => {
    const workers = navigator.serviceWorker;
    let request = 0;
    const refresh = async () => {
      if (downloading.current || !workers.controller) return;
      const current = ++request;
      try {
        const next = await requestPack(workers.controller, 'carjam-pack-status');
        if (current === request && !downloading.current) {
          setStatus(next);
          if (next.ready) setError(null);
        }
      } catch {
        if (current === request && !downloading.current) {
          setStatus(null);
          setError('Could not check offline puzzles. Try reloading while online.');
        }
      }
    };
    workers.addEventListener('controllerchange', refresh);
    window.addEventListener('focus', refresh);
    void refresh();
    // Car Jam can be visited directly without first loading the shelf.
    workers.register('/sw.js').catch(() => {
      if (!workers.controller) setError('Offline puzzle storage is unavailable in this browser.');
    });
    return () => {
      request++;
      workers.removeEventListener('controllerchange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const download = async () => {
    const worker = navigator.serviceWorker.controller;
    if (!worker || !status || downloading.current) return;
    downloading.current = true;
    setError(null);
    setProgress(status);
    try {
      setStatus(await requestPack(worker, 'carjam-pack-download', setProgress));
    } catch {
      setError('Could not download offline puzzles. Check your connection or available storage, then try again.');
    } finally {
      downloading.current = false;
      setProgress(null);
    }
  };

  return (
    <section className="no-print" aria-label="Offline puzzles" style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center',
      gap: '0.5rem', padding: '0.35rem 0.75rem', fontSize: '0.85rem',
    }}>
      {!status?.ready && (
        <button type="button" className="btn btn-secondary" onClick={download} disabled={!status || Boolean(progress)}>
          Download offline puzzles
        </button>
      )}
      {progress && <progress aria-label="Offline puzzle download progress" value={progress.completed} max={progress.total} />}
      <span role="status">
        {progress ? `${progress.completed} of ${progress.total} files saved`
          : status?.ready ? 'Offline puzzles ready'
          : status ? `About ${Math.ceil(status.bytes / 1_000_000)} MB on this device`
          : !error ? 'Checking offline puzzle storage…' : ''}
      </span>
      {error && <span role="alert">{error}</span>}
    </section>
  );
}

export function OfflinePack() {
  if (native || !import.meta.env.PROD || location.protocol === 'file:' || !('serviceWorker' in navigator)) return null;
  return <WebOfflinePack />;
}
