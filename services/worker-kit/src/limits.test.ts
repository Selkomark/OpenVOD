import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { Attempts, TooOften } from './attempts';
import { failureText } from './failure';
import { checkRoom, freeIn, needRoom, NoRoom } from './room';
import { Killed } from './turn';

let folder = '';
beforeAll(async () => { folder = await mkdtemp(path.join(tmpdir(), 'limits-')); });
afterAll(() => rm(folder, { recursive: true, force: true }));

test('a task that never ends is started three times, also by a new worker', async () => {
  for (let i = 0; i < 3; i++) await new Attempts(folder).begin('task/1');
  await expect(new Attempts(folder).begin('task/1')).rejects.toBeInstanceOf(TooOften);
  await new Attempts(folder).begin('task/2');
  await new Attempts(folder).end('task/1');
  await new Attempts(folder).begin('task/1');
  await new Attempts(folder).end('task/1');
  await new Attempts(folder).end('task/2');
  expect(await readdir(folder)).toEqual([]);
});

test('keeps 2 GB of the disk free', async () => {
  const GB = 1024 ** 3;
  expect(() => checkRoom(3 * GB, 5 * GB)).not.toThrow();
  expect(() => checkRoom(3 * GB, 4.5 * GB)).toThrow('5.0 GB is needed, 4.5 GB is free');
  expect(freeIn({ bavail: 10, bsize: 1048576, frsize: 4096 })).toBe(40960);
  expect(freeIn({ bavail: 10, bsize: 4096 })).toBe(40960);
  await expect(needRoom(folder, Number.MAX_SAFE_INTEGER)).rejects.toBeInstanceOf(NoRoom);
});

test('tells the visitor why, if that helps', () => {
  expect(failureText('It failed.', new Error('code 1'))).toBe('It failed.');
  expect(failureText('It failed.', new Killed())).toContain('CONVERT_MEMORY');
  expect(failureText('It failed.', new TooOften())).toContain('stopped each time');
  expect(failureText('It failed.', new NoRoom('There is not enough room.'))).toBe('It failed. There is not enough room.');
});
