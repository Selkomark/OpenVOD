import { useSyncExternalStore } from 'react';
import { downloadUrl } from '../api';
import { aloneWith } from '../keeping/alone';
import { keptIn } from '../keeping/keptFiles';
import { DownloadQueue } from './downloadQueue';
import { keepsInPhotos } from './keepsInPhotos';
import { loadPiece } from './loadPiece';

const onReturn = (back: () => void) => {
  const listener = () => { if (document.visibilityState === 'visible') back(); };
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};

/** Ends early when the visitor returns to the page, or when the network is back */
const wait = (ms: number) => new Promise<void>(resolve => {
  const done = () => { clearTimeout(timer); forget(); window.removeEventListener('online', done); resolve(); };
  const timer = setTimeout(done, ms);
  const forget = onReturn(done);
  window.addEventListener('online', done);
});

// Outside of the pages: it goes on whatever the visitor looks at
const queue = new DownloadQueue({
  load: (id, from, length, options) => loadPiece(downloadUrl(id), from, length, { ...options, onReturn }),
  kept: keptIn('downloads'),
  storage: { getItem: key => localStorage.getItem(key), setItem: (key, text) => localStorage.setItem(key, text) },
  room: async () => {
    const { quota, usage } = await navigator.storage.estimate();
    return quota === undefined ? null : quota - (usage ?? 0);
  },
  persist: async () => { await navigator.storage?.persist?.(); },
  share: files => navigator.share({ files }),
  wait,
  alone: aloneWith('openvod-downloads'),
});
// Other devices use the downloads of the browser
if (keepsInPhotos) {
  void queue.open();
  const forget = onReturn(() => queue.wake());
  // During development a changed file makes a new queue
  (import.meta as { hot?: { dispose(run: () => void): void } }).hot?.dispose(() => { queue.close(); forget(); });
}

/** Videos on their way to Photos. Unfinished ones go on by themselves when the page opens again. */
export const useDownloads = () => ({ ...useSyncExternalStore(queue.subscribe, queue.getState), queue });
