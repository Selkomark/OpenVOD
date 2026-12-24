import { expect, test } from 'vitest';
import { RequestError } from '../upload/runUpload';
import { Changed, Gone, loadPiece, SignedOut, type LoadOptions } from './loadPiece';

const part = (init: ResponseInit = {}, bytes = 4) => new Response(new Uint8Array(bytes), { status: 206, headers: { 'Content-Range': 'bytes 4-7/20', ETag: '"1"', 'Content-Type': 'video/mp4' }, ...init });
const load = (answer: () => Response | Promise<Response>, options: Partial<LoadOptions> = {}) =>
  loadPiece('/x', 4, 4, { signal: new AbortController().signal, onReturn: () => () => {}, fetch: (async () => answer()) as typeof fetch, ...options });

test('gives the piece, the size of the file and its version', async () => {
  const seen: number[] = [];
  const piece = await load(() => part(), { onBytes: n => seen.push(n) });
  expect(piece).toMatchObject({ size: 20, etag: '"1"' });
  expect(piece.bytes.size).toBe(4);
  expect(seen).toEqual([4]);
});

test('needs nobody who watches the progress', async () => {
  expect((await load(() => part())).bytes.size).toBe(4);
});

test('never takes a sign-in page for a piece', async () => {
  const html = { 'Content-Type': 'text/html; charset=utf-8' };
  for (const [status, headers] of [[200, html], [206, html], [401, html], [403, {}], [302, { Location: '/signin' }]] as const) {
    await expect(load(() => new Response(status === 302 ? null : '<h1>Sign in</h1>', { status, headers }))).rejects.toBeInstanceOf(SignedOut);
  }
});

test('believes that a video is gone only when OpenVOD itself says so', async () => {
  await expect(load(() => Response.json({ error: 'This video does not exist' }, { status: 404 }))).rejects.toBeInstanceOf(Gone);
  await expect(load(() => new Response('<h1>The app is off</h1>', { status: 404, headers: { 'Content-Type': 'text/html' } }))).rejects.toBeInstanceOf(RequestError);
});

test('refuses other bytes than it asked for', async () => {
  await expect(load(() => part({}, 3))).rejects.toMatchObject({ status: 0 });
  await expect(load(() => part({ headers: { 'Content-Range': 'bytes 0-3/20' } }))).rejects.toMatchObject({ status: 0 });
  await expect(load(() => new Response(new Uint8Array(20)))).rejects.toMatchObject({ status: 0 });
  await expect(load(() => new Response(null, { status: 416 }))).rejects.toBeInstanceOf(Changed);
});

const silent = (async (_: string, { signal }: RequestInit) => new Promise((_, reject) => { signal!.addEventListener('abort', () => reject(new Error('cut'))); })) as unknown as typeof fetch;

test('a silent connection counts as a lost one, and sooner after the visitor has been away', async () => {
  await expect(load(() => part(), { fetch: silent, silence: 10 })).rejects.toMatchObject({ status: 0 });
  let back = () => {};
  const started = Date.now();
  const waiting = load(() => part(), { fetch: silent, silence: 30, onReturn: f => { back = f; return () => {}; } });
  setTimeout(() => back(), 5);
  await expect(waiting).rejects.toMatchObject({ status: 0 });
  expect(Date.now() - started).toBeLessThan(200);
});

test('stops at once when it is cancelled', async () => {
  const control = new AbortController();
  const waiting = load(() => part(), { fetch: silent, signal: control.signal });
  control.abort();
  await expect(waiting).rejects.toMatchObject({ name: 'AbortError' });
});
