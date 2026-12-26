import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { TooOften } from '../../../worker-kit/src/attempts';
import { Killed } from '../../../worker-kit/src/turn';
import { TranscoderWorkerService } from './TranscoderWorkerService';

let folder = '';
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'worker-'));
  await writeFile(path.join(folder, 'film'), 'x');
});
afterAll(() => rm(folder, { recursive: true, force: true }));

let log: string[] = [];
let video: any;
let convert = async () => {};
let mayBegin = true;
beforeEach(() => { log = []; video = { status: 'TRANSCODING', metadata: { completed_resolutions: [] } }; convert = async () => {}; mayBegin = true; });

const api = {
  heartbeat: async () => { log.push('heartbeat'); },
  getVideo: async () => { if (video instanceof Error) throw video; return video; },
  postRenditionComplete: async (_id: string, size: number) => { log.push(`complete ${size}`); },
  updateStatus: async (_id: string, status: string, details?: string) => { log.push(`${status} ${details}`); },
};
const run = () => {
  const worker = new TranscoderWorkerService(api, {} as any, { transcodeVideo: async () => { log.push('convert'); await convert(); } }, folder,
    { begin: async () => { if (!mayBegin) throw new TooOften(); }, end: async () => { log.push('end'); } }, 0);
  return worker.handle({
    id: '1', data: { toString: () => JSON.stringify({ videoId: 'v', resolution: 720, diskPath: path.join(folder, 'film') }) },
    ack: () => { log.push('ack'); }, nack: () => { log.push('nack'); },
  });
};

test('confirms a task only when the size is made', async () => {
  await run();
  expect(log).toEqual(['heartbeat', 'convert', 'complete 720', 'end', 'ack']);
});

test('says so when memory ran out, and does not try for ever', async () => {
  convert = async () => { throw new Killed(); };
  await run();
  expect(log.slice(2)).toEqual([expect.stringContaining('ERROR The 720p version could not be made. It needed more memory'), 'end', 'ack']);
});

test('gives up on a task that stopped the service too often', async () => {
  mayBegin = false;
  await run();
  expect(log).toEqual(['heartbeat', expect.stringContaining('stopped each time'), 'end', 'ack']);
});

test('leaves out what is deleted, failed or already made', async () => {
  for (const other of [null, { status: 'ERROR', metadata: {} }, { status: 'TRANSCODING', metadata: { completed_resolutions: [720] } }]) {
    log = [];
    video = other;
    await run();
    expect(log).toEqual(['heartbeat', 'ack']);
  }
});

test('gives the task back while the API is away', async () => {
  video = new Error('refused');
  await run();
  expect(log).toEqual(['heartbeat', 'nack']);
});
