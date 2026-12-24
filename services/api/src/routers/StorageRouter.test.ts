import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { Hono } from 'hono';
import { createStorageRouter } from './StorageRouter';

const ID = '11111111-1111-4111-8111-111111111111';
const V = '0123456789abcdef';
let root: string, app: Hono;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'storage-'));
  for (const file of [`packaged/${ID}/${V}/1080p/1.mp4`, `packaged/${ID}/${V}/master.m3u8`, `packaged/${ID}/${V}/manifest.mpd`,
    `packaged/${ID}/1080p.mp4`, `packaged/${ID}/master.m3u8`, `thumbnails/${ID}/144p/01.jpeg`, `covers/${ID}/${V}.jpg`,
    `ingest/${ID}.mp4`, `transcoded/${ID}/1080p.mp4`, `uploads/${ID}.json`]) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), 'content');
  }
  app = new Hono().route('/storage', createStorageRouter(root));
});
afterAll(() => fs.rm(root, { recursive: true }));

const get = async (file: string) => {
  const res = await app.request(`/storage/${file}`);
  return [res.status, res.headers.get('cache-control')];
};

test('a CDN may keep the pieces of a package, and nothing else', async () => {
  expect(await get(`packaged/${ID}/${V}/1080p/1.mp4`)).toEqual([200, 'public, max-age=31536000, immutable']);
  expect(await get(`packaged/${ID}/${V}/master.m3u8`)).toEqual([200, 'no-cache']);
  expect(await get(`packaged/${ID}/${V}/manifest.mpd`)).toEqual([200, 'no-cache']);
  expect(await get(`thumbnails/${ID}/144p/01.jpeg`)).toEqual([200, 'private, max-age=86400']);
  expect(await get(`covers/${ID}/${V}.jpg`)).toEqual([200, 'private, max-age=86400']);
});

test('videos packaged before still play, uncached', async () => {
  expect(await get(`packaged/${ID}/1080p.mp4`)).toEqual([200, 'no-cache']);
  expect(await get(`packaged/${ID}/master.m3u8`)).toEqual([200, 'no-cache']);
});

test('uploads, converted files and other paths are not served', async () => {
  for (const file of [`ingest/${ID}.mp4`, `transcoded/${ID}/1080p.mp4`, `uploads/${ID}.json`, `packaged/${ID}`,
    `packaged/${ID}/..%2F..%2Fingest%2F${ID}.mp4`, `packaged/${ID}/${V}/1080p/2.mp4`]) {
    expect(await get(file)).toEqual([404, 'no-store']);
  }
});
