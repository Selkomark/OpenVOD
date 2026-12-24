import { RequestError } from '../upload/runUpload';

export interface Piece {
  bytes: Blob;
  /** Of the whole file */
  size: number;
  etag: string;
}

/** A sign-in page in front of OpenVOD answered instead of OpenVOD */
export class SignedOut extends Error {}
/** OpenVOD has no such video any more */
export class Gone extends Error {}
/** The file is shorter than before, so it is another one */
export class Changed extends Error {}

export interface LoadOptions {
  signal: AbortSignal;
  onBytes?: (bytes: number) => void;
  fetch?: typeof fetch;
  /** Calls back when the visitor returns to the page */
  onReturn: (back: () => void) => () => void;
  silence?: number;
}

const SILENCE = 30_000;
const SILENCE_AFTER_RETURN = 3000;

/** Loads one part of a file, and only accepts it from OpenVOD itself */
export async function loadPiece(url: string, from: number, length: number, { signal, onBytes, fetch: load = fetch, onReturn, silence = SILENCE }: LoadOptions): Promise<Piece> {
  signal.throwIfAborted();
  const control = new AbortController();
  const stop = () => control.abort();
  signal.addEventListener('abort', stop);
  // A phone can lose its network without an error, so silence counts as one
  let timer = setTimeout(stop, silence);
  const listen = (ms: number) => { clearTimeout(timer); timer = setTimeout(stop, ms); };
  // While the page slept its connection was mostly cut, sometimes without an error
  const forget = onReturn(() => listen(Math.min(silence, SILENCE_AFTER_RETURN)));
  try {
    const res = await load(url, { headers: { Range: `bytes=${from}-${from + length - 1}` }, signal: control.signal, cache: 'no-store', redirect: 'manual' });
    const type = res.headers.get('Content-Type') ?? '';
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400) || res.status === 401 || res.status === 403 || (res.ok && type.startsWith('text/html'))) throw new SignedOut();
    if (res.status === 416) throw new Changed();
    // Something in between can also say 404 while OpenVOD is off
    if (res.status === 404 && type.includes('json')) throw new Gone((await res.json().catch(() => null))?.error);
    const [, start, size] = /^bytes (\d+)-\d+\/(\d+)$/.exec(res.headers.get('Content-Range') ?? '') ?? [];
    if (res.status !== 206 || Number(start) !== from || !Number(size)) throw new RequestError(0);

    const parts: BlobPart[] = [];
    let got = 0;
    const reader = res.body!.getReader();
    for (;;) {
      listen(silence);
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as BlobPart);
      got += value.length;
      onBytes?.(got);
    }
    if (got !== Math.min(length, Number(size) - from)) throw new RequestError(0);
    return { bytes: new Blob(parts), size: Number(size), etag: res.headers.get('ETag') ?? '' };
  } catch (err) {
    signal.throwIfAborted();
    if (err instanceof SignedOut || err instanceof Gone || err instanceof Changed || err instanceof RequestError) throw err;
    throw new RequestError(0);
  } finally {
    clearTimeout(timer);
    forget();
    signal.removeEventListener('abort', stop);
    control.abort();
  }
}
