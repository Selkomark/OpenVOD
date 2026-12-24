import { expect, test } from 'vitest';
import { fetchPieces, PIECE } from './fetchPieces';
import { fileName } from '../ui/SaveDialog';

const SIZE = PIECE * 2 + 5;

function server(failures: (Error | number | null)[] = [], etag = () => '"1"') {
  const ranges: string[] = [];
  const load = (async (_: string, init: RequestInit) => {
    const range = new Headers(init.headers).get('Range')!;
    const failure = failures.shift();
    if (failure instanceof Error) throw failure;
    if (failure) return new Response(null, { status: failure });
    ranges.push(range);
    const [from, to] = /(\d+)-(\d+)/.exec(range)!.slice(1).map(Number) as [number, number];
    const last = Math.min(to, SIZE - 1);
    return new Response(new Uint8Array(last - from + 1), { status: 206, headers: { 'Content-Range': `bytes ${from}-${last}/${SIZE}`, ETag: etag() } });
  }) as typeof fetch;
  return { ranges, load };
}

const get = (load: typeof fetch, onProgress = (_: number, __: number) => {}) =>
  fetchPieces('/x', { signal: new AbortController().signal, onProgress, fetch: load, wait: async () => {} });

test('loads everything in order and tells how far it is', async () => {
  const { load, ranges } = server();
  const seen: number[][] = [];
  const pieces = await get(load, (...at) => seen.push(at));
  expect(pieces.map(p => p.size)).toEqual([PIECE, PIECE, 5]);
  expect(ranges).toHaveLength(3);
  expect(seen[2]).toEqual([SIZE, SIZE]);
});

test('loads only the lost piece again', async () => {
  const { load, ranges } = server([null, new TypeError('network'), 502]);
  await get(load);
  expect(ranges).toHaveLength(3);
});

test('gives up when the server stays away, or the video is gone', async () => {
  await expect(get(server(Array(9).fill(new TypeError('network'))).load)).rejects.toThrow('server on');
  await expect(get(server([404]).load)).rejects.toThrow('can not be saved');
});

test('never mixes two versions of a file', async () => {
  let n = 0;
  await expect(get(server([], () => `"${n++}"`).load)).rejects.toThrow('changed');
});

test('names that a phone accepts', () => {
  expect(fileName('Sea / sun: "1"', [])).toBe('Sea   sun   1.mp4');
  expect(fileName('Sea', ['Sea.mp4'])).toBe('Sea 2.mp4');
  expect(fileName('??', [])).toBe('video.mp4');
});
