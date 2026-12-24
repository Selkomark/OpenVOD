/** What the API answered. `status` 0 means that there was no answer. */
export class RequestError extends Error {
  constructor(readonly status: number, message = 'The server could not be reached') {
    super(message);
  }
}

export interface Transport {
  offset(id: string): Promise<number>;
  send(id: string, offset: number, piece: Blob, onSent: (bytes: number) => void, signal: AbortSignal): Promise<number>;
  finish(id: string): Promise<{ id: string }>;
}

/** Thrown when the browser can no longer read the file: it was moved, or a phone has removed its temporary copy */
export class UnreadableFile extends Error {}

const MB = 1024 * 1024;
export const FIRST_PIECE = MB;
/** What a refresh can lose at most, in time. Sending less at once would waste a slow connection on waiting. */
const PIECE_TAKES = 3000;

/** The next piece, so that each takes about three seconds, whatever the connection */
export const nextPiece = (bytes: number, ms: number) => Math.round(Math.min(8 * MB, Math.max(MB / 2, (bytes / Math.max(ms, 1)) * PIECE_TAKES)));

const LONGEST_WAIT = 30_000;

// 409 means that the API is at another position: ask for it and go on from there
const canRecover = (err: unknown) =>
  err instanceof RequestError && (err.status === 0 || err.status === 408 || err.status === 409 || err.status === 429 || err.status >= 500);

interface Patience {
  signal: AbortSignal;
  /** True while the connection is lost and the upload waits to try again */
  onWaiting: (waiting: boolean) => void;
  /** Resolves after `ms`, and not before the browser is online */
  wait: (ms: number) => Promise<void>;
}

/** Does the work again, after growing waits, until it succeeds or gets an answer that will not change */
export async function retrying<T>(work: (progressed: () => void) => Promise<T>, { signal, onWaiting, wait }: Patience): Promise<T> {
  let failures = 0;
  for (;;) {
    try {
      const result = await work(() => { failures = 0; });
      onWaiting(false);
      return result;
    } catch (err) {
      signal.throwIfAborted();
      if (!canRecover(err)) throw err;
      onWaiting(true);
      await wait(Math.min(1000 * 2 ** failures++, LONGEST_WAIT));
      signal.throwIfAborted();
    }
  }
}

interface Options extends Patience {
  transport: Transport;
  /** How much was sent, and how much of that the API has for certain */
  onProgress: (bytes: number, stored: number) => void;
  size?: typeof nextPiece;
}

/** Sends the rest of the file and finishes the upload. Goes on from whatever the API already has. */
export function runUpload(id: string, file: Blob, { transport, onProgress, size = nextPiece, ...patience }: Options) {
  const { signal, onWaiting } = patience;
  let piece = size(FIRST_PIECE, PIECE_TAKES);
  return retrying(async (progressed) => {
    let offset = await transport.offset(id);
    while (offset < file.size) {
      signal.throwIfAborted();
      onProgress(offset, offset);
      const [from, started] = [offset, Date.now()];
      offset = await transport.send(id, from, file.slice(from, from + piece), sent => {
        onWaiting(false);
        onProgress(from + sent, from);
      }, signal);
      piece = size(offset - from, Date.now() - started);
      progressed();
    }
    signal.throwIfAborted();
    onProgress(file.size, file.size);
    return transport.finish(id);
  }, patience);
}
