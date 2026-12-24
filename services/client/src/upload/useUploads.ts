import { useEffect, useSyncExternalStore } from 'react';
import { aloneWith } from '../keeping/alone';
import { keptIn } from '../keeping/keptFiles';
import { fingerprintOf } from './fingerprint';
import { cancelUpload, createUpload, transport } from './transport';
import { UploadQueue } from './uploadQueue';

// Outside of the pages: it goes on whatever the visitor looks at
const queue = new UploadQueue({
  transport, create: createUpload, cancel: cancelUpload, kept: keptIn('uploads'), fingerprint: fingerprintOf, alone: aloneWith('vod-uploads'),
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
