import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { UploadService } from '../services/UploadService';
import { createUploadRouter } from './UploadRouter';

const VIDEO = '11111111-1111-4111-8111-111111111111';
const content = crypto.getRandomValues(new Uint8Array(3000));
let root: string, created: any[], events: any[], queueFails: boolean;
let service: UploadService, app: ReturnType<typeof createUploadRouter>;

const start = () => {
  service = new UploadService(
    { createVideo: async (dto: any) => { created.push(dto); return { id: VIDEO, filename: dto.filename, status: 'UPLOADED' as const }; }, updateGcsPath: (async () => {}) as any },
    { publishEvent: async (topic, payload) => { if (queueFails) throw new Error('queue is down'); events.push([topic, payload]); return '1'; } },
    root,
  );
  app = createUploadRouter(service);
};
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'uploads-')); created = []; events = []; queueFails = false; start(); });
afterEach(() => fs.rm(root, { recursive: true }));

const call = async (method: string, url: string, body?: any, headers?: Record<string, string>) => {
  const res = await app.request(url, { method, body, headers });
  return { status: res.status, ...(await res.json()) as any };
};
const create = (over = {}) => call('POST', '/', JSON.stringify({ filename: 'clip.MOV', size: content.length, type: 'video/quicktime', ...over }));
const send = (id: string, from: number, to: number) => call('PATCH', `/${id}`, content.slice(from, to), { 'Upload-Offset': String(from) });

test('continues where it stopped, also after a restart of the service, and keeps every byte', async () => {
  const { id } = await create();
  expect((await send(id, 0, 1000)).offset).toBe(1000);
  start();
  expect((await call('GET', `/${id}`)).offset).toBe(1000);
  await send(id, 1000, 3000);
  expect(await call('POST', `/${id}/finish`)).toMatchObject({ status: 'UPLOADED', id: VIDEO });
  const file = path.join(root, 'ingest', `${VIDEO}.MOV`);
  expect(new Uint8Array(await fs.readFile(file))).toEqual(content);
  expect(events).toEqual([['video_uploaded', { videoId: VIDEO, diskPath: file }]]);
});

test('a piece that was lost or sent twice is refused with the right position', async () => {
  const { id } = await create();
  await send(id, 0, 1000);
  expect(await send(id, 2000, 3000)).toMatchObject({ status: 409, offset: 1000 });
  expect(await send(id, 0, 1000)).toMatchObject({ status: 409, offset: 1000 });
});

test('finishing again starts nothing a second time', async () => {
  const { id } = await create();
  await send(id, 0, 3000);
  const first = await call('POST', `/${id}/finish`);
  start();
  expect(await call('POST', `/${id}/finish`)).toEqual(first);
  expect([created.length, events.length]).toEqual([1, 1]);
});

test('finishing can be repeated when the queue was down, without a second video', async () => {
  const { id } = await create();
  await send(id, 0, 3000);
  queueFails = true;
  expect((await call('POST', `/${id}/finish`)).status).toBe(500);
  queueFails = false;
  expect((await call('POST', `/${id}/finish`)).id).toBe(VIDEO);
  expect([created.length, events.length]).toEqual([1, 1]);
});

test('an incomplete or too long file is refused', async () => {
  const { id } = await create({ size: 2000 });
  expect((await send(id, 0, 3000)).status).toBe(400);
  await send(id, 0, 1000);
  expect(await call('POST', `/${id}/finish`)).toMatchObject({ status: 409, offset: 1000 });
  expect(created).toEqual([]);
});

test('cancelling removes the pieces, but never a finished video', async () => {
  const { id } = await create();
  await send(id, 0, 1000);
  expect((await call('DELETE', `/${id}`)).status).toBe(200);
  expect((await call('GET', `/${id}`)).status).toBe(404);
  expect(await fs.readdir(path.join(root, 'uploads'))).toEqual([]);

  const done = await create();
  await send(done.id, 0, 3000);
  await call('POST', `/${done.id}/finish`);
  expect((await call('DELETE', `/${done.id}`)).status).toBe(409);
});

test('removes uploads that nobody continued for a day, and nothing else', async () => {
  const { id } = await create();
  await send(id, 0, 3000);
  await call('POST', `/${id}/finish`);
  const open = await create();
  await service.removeAbandoned(Date.now() + 23 * 3600_000);
  expect((await call('GET', `/${open.id}`)).status).toBe(200);
  await service.removeAbandoned(Date.now() + 25 * 3600_000);
  expect((await call('GET', `/${open.id}`)).status).toBe(404);
  expect(await fs.readdir(path.join(root, 'ingest'))).toEqual([`${VIDEO}.MOV`]);
});

test('refuses bad input, and never takes a path or an odd extension from the page', async () => {
  for (const bad of [{ size: 0 }, { size: 1.5 }, { size: '9' }, { filename: '' }, { type: 'text/html' }]) expect((await create(bad)).status).toBe(400);
  expect((await create({ size: 3 * 1024 ** 3 })).status).toBe(413);
  expect((await call('GET', '/..%2F..%2Fsecret')).status).toBe(404);
  const { id } = await create();
  expect((await call('PATCH', `/${id}`, content, { 'Upload-Offset': '-1' })).status).toBe(400);

  const odd = await create({ filename: '../../x.mp4"; touch y', size: 10 });
  await call('PATCH', `/${odd.id}`, content.slice(0, 10), { 'Upload-Offset': '0' });
  await call('POST', `/${odd.id}/finish`);
  expect(events[0][1].diskPath).toBe(path.join(root, 'ingest', `${VIDEO}.mp4`));
});
