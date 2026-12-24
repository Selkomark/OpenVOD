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

export const PIECE = 4 * 1024 * 1024;
const LONGEST_WAIT = 30_000;

// 409 means that the API is at another position: ask for it and go on from there
const canRecover = (err: unknown) =>
  err instanceof RequestError && (err.status === 0 || err.status === 408 || err.status === 409 || err.status === 429 || err.status >= 500);

interface Options {
  transport: Transport;
  signal: AbortSignal;
  onProgress: (bytes: number) => void;
  /** True while the connection is lost and the upload waits to try again */
  onWaiting: (waiting: boolean) => void;
  /** Resolves after `ms`, and not before the browser is online */
  wait: (ms: number) => Promise<void>;
}

/** Sends the rest of the file and finishes the upload. Goes on from whatever the API already has. */
export async function runUpload(id: string, file: Blob, { transport, signal, onProgress, onWaiting, wait }: Options) {
  let failures = 0;
  for (;;) {
    try {
      let offset = await transport.offset(id);
      while (offset < file.size) {
        signal.throwIfAborted();
        onProgress(offset);
        const from = offset;
        offset = await transport.send(id, from, file.slice(from, from + PIECE), sent => {
          onWaiting(false);
          onProgress(from + sent);
        }, signal);
        failures = 0;
      }
      signal.throwIfAborted();
      onProgress(file.size);
      const video = await transport.finish(id);
      onWaiting(false);
      return video;
    } catch (err) {
      signal.throwIfAborted();
      if (!canRecover(err)) throw err;
      onWaiting(true);
      await wait(Math.min(1000 * 2 ** failures++, LONGEST_WAIT));
      signal.throwIfAborted();
    }
  }
}
