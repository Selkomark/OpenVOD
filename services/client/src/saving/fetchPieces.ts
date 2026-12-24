export const PIECE = 8 * 1024 * 1024;
const TRIES = 5;

interface Options {
  signal: AbortSignal;
  onProgress: (bytes: number, total: number) => void;
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Loads a file in pieces. A lost connection costs one piece, and the browser can put each piece on the disk,
 * so that a phone does not need the whole video in its memory.
 */
export async function fetchPieces(url: string, { signal, onProgress, fetch: load = fetch, wait = ms => new Promise(r => setTimeout(r, ms)) }: Options): Promise<Blob[]> {
  const pieces: Blob[] = [];
  let [at, total, version] = [0, Infinity, ''];
  let failures = 0;
  while (at < total) {
    signal.throwIfAborted();
    try {
      const res = await load(url, { headers: { Range: `bytes=${at}-${at + PIECE - 1}` }, signal, cache: 'no-store' });
      const size = Number(/\/(\d+)$/.exec(res.headers.get('Content-Range') ?? '')?.[1]);
      const etag = res.headers.get('ETag') ?? '';
      if (res.status >= 400 && res.status < 500) throw new Final('This video can not be saved at the moment.');
      if (res.status !== 206 || !size) throw new Error(`Unexpected answer (${res.status})`);
      if (version && version !== etag) throw new Final('The video was changed while it was loading. Please try again.');
      const piece = await res.blob();
      if (piece.size !== Math.min(PIECE, size - at)) throw new Error('The piece is not complete');
      pieces.push(piece);
      [at, total, version] = [at + piece.size, size, etag];
      failures = 0;
      onProgress(at, total);
    } catch (err) {
      signal.throwIfAborted();
      if (err instanceof Final) throw err;
      if (++failures === TRIES) throw new Error('OpenVOD could not be reached. Is its server on?');
      await wait(1000 * failures);
    }
  }
  return pieces;
}

class Final extends Error {}
