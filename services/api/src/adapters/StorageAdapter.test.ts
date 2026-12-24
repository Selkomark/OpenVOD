import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { StorageAdapter } from './StorageAdapter';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const VERSION = '0123456789abcdef';
let outside: string, root: string, storage: StorageAdapter;

const files = (id: string) => [
  `ingest/${id}.mov`, `transcoded/${id}/1080p.mp4`, `transcoded/${id}/720p.mp4`,
  `packaged/${id}/${VERSION}/720p/1.mp4`, `thumbnails/${id}/720p/01.jpeg`, `covers/${id}/${VERSION}.jpg`,
];
const write = async (file: string, content = 'content') => {
  await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await fs.writeFile(path.join(root, file), content);
};
const left = async () => (await fs.readdir(outside, { recursive: true, withFileTypes: true }))
  .filter(e => !e.isDirectory()).map(e => path.relative(outside, path.join(e.parentPath, e.name))).sort();

beforeEach(async () => {
  outside = await fs.mkdtemp(path.join(os.tmpdir(), 'vod-'));
  root = path.join(outside, 'storage');
  storage = new StorageAdapter(root);
  for (const file of [...files(A), ...files(B), 'uploads/x.part']) await write(file);
  await fs.writeFile(path.join(outside, 'precious.txt'), 'content');
});
afterEach(() => fs.rm(outside, { recursive: true, force: true }));

test('removing a video removes all of its files and nothing else', async () => {
  await storage.removeVideo(A);
  expect(await left()).toEqual(['precious.txt', ...[...files(B), 'uploads/x.part'].map(f => `storage/${f}`)].sort());
  await storage.removeVideo(A); // Again is no problem
});

test('an id that is not one removes nothing', async () => {
  const before = await left();
  for (const id of ['', '.', '..', '../..', '/', '*', A.slice(0, 8), `${A}/..`, `../${A}`, `${A}\n`, A.toUpperCase().replace('1', 'A'), undefined, null] as string[]) {
    await expect(storage.removeVideo(id)).rejects.toThrow('Invalid video id');
    await expect(storage.removeOriginal(id)).rejects.toThrow('Invalid video id');
    await expect(storage.removeCovers(id)).rejects.toThrow('Invalid video id');
    await expect(storage.removeConverted(id, [720])).rejects.toThrow('Invalid video id');
  }
  for (const size of ['../../x', 1.5, NaN] as number[]) await expect(storage.removeConverted(A, [size])).rejects.toThrow('Invalid size');
  expect(await left()).toEqual(before);
});

test('a link to another folder is removed, but not what it leads to', async () => {
  await fs.mkdir(path.join(outside, 'elsewhere'));
  await fs.writeFile(path.join(outside, 'elsewhere', 'keep.txt'), 'content');
  await fs.rm(path.join(root, 'packaged', A), { recursive: true });
  await fs.symlink(path.join(outside, 'elsewhere'), path.join(root, 'packaged', A));
  await fs.rm(path.join(root, 'ingest', `${A}.mov`));
  await fs.symlink(path.join(outside, 'precious.txt'), path.join(root, 'ingest', `${A}.mov`));
  await storage.removeVideo(A);
  expect(await left()).toContain('elsewhere/keep.txt');
  expect(await left()).toContain('precious.txt');
  expect(await fs.readdir(path.join(root, 'packaged'))).toEqual([B]);
});

test('removes only the original, or only the converted files that were named', async () => {
  await storage.removeOriginal(A);
  await storage.removeConverted(A, [720]);
  expect(await storage.convertedSizes(A)).toEqual([1080]);
  const missing = [...files(A), ...files(B)].filter(f => !f.includes(`ingest/${A}`) && f !== `transcoded/${A}/720p.mp4`);
  expect(await left()).toEqual(['precious.txt', ...[...missing, 'uploads/x.part'].map(f => `storage/${f}`)].sort());
});

test('keeps one own cover', async () => {
  const next = 'fedcba9876543210';
  await storage.saveCover(A, next, new Uint8Array([1]));
  await storage.removeCovers(A, next);
  expect(await fs.readdir(path.join(root, 'covers', A))).toEqual([`${next}.jpg`]);
  await expect(storage.saveCover(A, '../x', new Uint8Array([1]))).rejects.toThrow('Invalid version');
});

test('measures what each video uses, and the disk', async () => {
  await write(`transcoded/${A}/1080p.mp4`, 'x'.repeat(200_000));
  await write('packaged/notes/readme.txt', 'x'.repeat(200_000));
  const usage = await storage.usage();
  expect([...usage.keys()].sort()).toEqual([A, B]);
  expect(usage.get(A)!.original).toBe('content'.length);
  expect(usage.get(A)!.converted).toBeGreaterThanOrEqual(200_000);
  expect(usage.get(A)!.streaming).toBeGreaterThan(0);
  const disk = (await storage.disk())!;
  expect(disk.total).toBeGreaterThan(disk.free);
  expect(await new StorageAdapter('/no/such/folder').disk()).toBeNull();
  expect((await new StorageAdapter('/no/such/folder').usage()).size).toBe(0);
});
