import { expect, test } from 'vitest';
import { nextPiece, RequestError, runUpload, type Transport } from './runUpload';

const PIECE = 4 * 1024 * 1024;
const file = new Blob([new Uint8Array(PIECE * 2 + 10)]);

/** An API that keeps the pieces, and fails or loses its answer where a test says so */
function fakeApi(stored = 0) {
  const api = {
    stored, sent: [] as number[], finished: 0, before: [] as (Error | null)[], loseAnswer: 0, failFinish: 0,
    offset: async () => api.stored,
    send: async (_: string, offset: number, piece: Blob) => {
      const err = api.before.shift();
      if (err) throw err;
      if (offset !== api.stored) throw new RequestError(409);
      api.sent.push(offset);
      api.stored += piece.size;
      if (api.loseAnswer-- > 0) throw new RequestError(0);
      return api.stored;
    },
    finish: async () => {
      api.finished++;
      if (api.failFinish-- > 0) throw new RequestError(0);
      return { id: 'video' };
    },
  };
  return api satisfies Transport & Record<string, unknown>;
}

const run = (api: Transport, waits: number[] = [], signal = new AbortController().signal) =>
  runUpload('id', file, { transport: api, size: () => PIECE, signal, onProgress: () => {}, onWaiting: () => {}, wait: async ms => { waits.push(ms); } });

test('continues with the piece that the API does not have yet', async () => {
  const api = fakeApi(PIECE);
  expect(await run(api)).toEqual({ id: 'video' });
  expect(api.sent).toEqual([PIECE, PIECE * 2]);
});

test('sends a lost piece again, with growing waits', async () => {
  const api = fakeApi();
  api.before = [null, new RequestError(0), new RequestError(502), new RequestError(0)];
  const waits: number[] = [];
  await run(api, waits);
  expect(waits).toEqual([1000, 2000, 4000]);
  expect(api.sent).toEqual([0, PIECE, PIECE * 2]);
});

test('does not send a piece twice when only the answer was lost', async () => {
  const api = fakeApi();
  api.loseAnswer = 1;
  await run(api);
  expect(api.sent).toEqual([0, PIECE, PIECE * 2]);
});

test('repeats the last call when its answer was lost', async () => {
  const api = fakeApi();
  api.failFinish = 2;
  await run(api);
  expect(api.finished).toBe(3);
});

test('stops at an answer that will not change', async () => {
  const api = fakeApi();
  api.before = [new RequestError(404, 'gone')];
  await expect(run(api)).rejects.toThrow('gone');
});

test('stops when cancelled', async () => {
  const api = fakeApi();
  const cancel = new AbortController();
  api.before = [new RequestError(0)];
  const upload = runUpload('id', file, { transport: api, size: () => PIECE, signal: cancel.signal, onProgress: () => {}, onWaiting: () => {}, wait: async () => cancel.abort() });
  await expect(upload).rejects.toThrow();
  expect(api.sent).toEqual([]);
});

test('sends pieces of about three seconds', () => {
  const MB = 1024 * 1024;
  expect(nextPiece(MB, 1000)).toBe(3 * MB);
  expect(nextPiece(MB, 60_000)).toBe(MB / 2);
  expect(nextPiece(MB, 0)).toBe(8 * MB);
});
