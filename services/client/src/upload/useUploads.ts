import { useEffect, useSyncExternalStore } from 'react';
import { fingerprintOf, keptFiles } from './keptFiles';
import { cancelUpload, createUpload, transport } from './transport';
import { UploadQueue } from './uploadQueue';

const LOCK = 'vod-uploads';

/** Held until the page closes, or until the queue does */
function alone(onBusy: () => void, signal: AbortSignal) {
  if (!navigator.locks) return Promise.resolve(); // Not on plain http
  return new Promise<void>((resolve, reject) => {
    const hold = () => new Promise<void>(release => { resolve(); signal.addEventListener('abort', () => release()); });
    navigator.locks.request(LOCK, { ifAvailable: true }, lock => {
      if (lock) return hold();
      onBusy();
      navigator.locks.request(LOCK, { signal }, hold).catch(reject);
    }).catch(reject);
  });
}

// Outside of the pages: it goes on whatever the visitor looks at
const queue = new UploadQueue({
  transport, create: createUpload, cancel: cancelUpload, kept: keptFiles, fingerprint: fingerprintOf, alone,
  storage: { getItem: key => localStorage.getItem(key), setItem: (key, text) => localStorage.setItem(key, text), removeItem: key => localStorage.removeItem(key) },
  wait: async (ms) => {
    await new Promise(r => setTimeout(r, ms));
    if (!navigator.onLine) await new Promise(r => window.addEventListener('online', r, { once: true }));
  },
});
void queue.open();
// During development a changed file makes a new queue
(import.meta as { hot?: { dispose(run: () => void): void } }).hot?.dispose(() => queue.close());

/** The uploads of this browser, one after another. Unfinished ones go on by themselves when the page opens again. */
export function useUploads(onDone: () => void) {
  const state = useSyncExternalStore(queue.subscribe, queue.getState);
  useEffect(() => { queue.onDone = onDone; }, [onDone]);
  return { ...state, queue };
}
