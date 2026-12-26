import { expect, test } from 'bun:test';
import { createVideoRouter as create } from './VideoRouter';
import { LibraryService } from '../services/LibraryService';
import { TranscodeProgress } from '../services/transcodeProgress';

const removed: string[] = [];
const storage = { convertedSizes: async () => [720, 1080], removeConverted: async (id: string, sizes: number[]) => { removed.push(`${id} ${sizes}`); } };
const transcoding = new TranscodeProgress();
const createVideoRouter = (controller: any, repo: any, queue?: any) =>
  create(controller, repo, queue, new LibraryService(repo, storage as any, transcoding), transcoding);

const withKey = '11111111-1111-4111-8111-111111111111';
const withoutKey = '22222222-2222-4222-8222-222222222222';
const videos: Record<string, any> = {
  [withKey]: { metadata: { drm_key: '000102030405060708090a0b0c0d0eff' } },
  [withoutKey]: { metadata: null },
};
const asked: string[] = [];
const repo = { getVideo: async (id: string) => { asked.push(id); return videos[id]; } };
const router = createVideoRouter({} as any, repo as any);

test('gives native HLS players the raw 16 bytes of the key', async () => {
  const res = await router.request(`/${withKey}/drm-key`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('application/octet-stream');
  expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255]);
});

test('answers 404 for a video without a key and for an unknown video', async () => {
  expect((await router.request(`/${withoutKey}/drm-key`)).status).toBe(404);
  expect((await router.request('/33333333-3333-4333-8333-333333333333/drm-key')).status).toBe(404);
});

test('answers 404 for a malformed id without asking the database', async () => {
  asked.length = 0;
  expect((await router.request('/nonsense/drm-key')).status).toBe(404);
  expect(asked).toEqual([]);
});

test('tries a failed step again, but not one that is still running', async () => {
  const events: any[] = [];
  let status = 'ERROR';
  const failing = {
    getVideo: async () => ({ id: withKey, status, gcs_path: 'file:///app/storage/ingest/x.mov', metadata: {}, created_at: new Date() }),
    getHistory: async () => [
      { status: 'PACKAGING', timestamp: new Date(), details: null },
      { status: 'ERROR', timestamp: new Date(), details: 'The video could not be prepared for streaming.' },
    ],
    getLastActive: async () => [],
    updateStatus: async (_id: string, next: string) => { status = next; events.push(next); },
  };
  const queue = { publishEvent: async (topic: string, payload: any) => { events.push(topic, payload.videoId); } };
  const app = createVideoRouter({} as any, failing as any, queue as any);

  expect((await app.request(`/${withKey}/retry`, { method: 'POST' })).status).toBe(200);
  expect(events).toEqual(['TRANSCODED', 'package_task', withKey]);
  expect((await app.request(`/${withKey}/retry`, { method: 'POST' })).status).toBe(409);
});

test('workers can report that they analyze or failed', async () => {
  const seen: string[] = [];
  const app = createVideoRouter({} as any, { updateStatus: async (_: string, s: string) => { seen.push(s); return true; } } as any);
  for (const status of ['ANALYZING', 'ERROR']) {
    const res = await app.request(`/${withKey}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
    expect(res.status).toBe(200);
  }
  expect(seen).toEqual(['ANALYZING', 'ERROR']);
});

test('a new package takes effect with its keys, and the player is told where it is', async () => {
  const video: any = { id: withKey, status: 'PUBLISHED', metadata: { width: 640 }, created_at: new Date(), updated_at: new Date() };
  const app = createVideoRouter({} as any, {
    getVideo: async () => video, getHistory: async () => [], getLastActive: async () => [], updateMetadata: async (_: string, m: any) => { video.metadata = m; },
  } as any);
  const path = async () => (await (await app.request(`/${withKey}`)).json() as any).stream_path;
  const store = (body: any) => app.request(`/${withKey}/package`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const pack = { version: '0123456789abcdef', keyId: 'a'.repeat(32), key: 'b'.repeat(32) };

  expect(await path()).toBe(`/storage/packaged/${withKey}`);
  expect((await store({ ...pack, version: '../../ingest' })).status).toBe(400);
  expect((await store(pack)).status).toBe(200);
  expect(await path()).toBe(`/storage/packaged/${withKey}/0123456789abcdef`);
  expect(video.metadata).toEqual({ width: 640, package: pack.version, drm_key_id: pack.keyId, drm_key: pack.key });
});

test('once a video is packaged, its leftovers go and its preview pictures are made', async () => {
  const events: any[] = [];
  const app = createVideoRouter({} as any, { updateStatus: async () => true, getVideo: async () => ({ id: withKey, gcs_path: 'file:///x.mov', metadata: { target_resolutions: [1080, 720] } }) },
    { publishEvent: async (topic: string, payload: any) => { events.push([topic, payload.targetResolutions]); } });
  const report = (status: string) => app.request(`/${withKey}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
  await report('PACKAGING');
  expect(removed).toEqual([]);
  await report('PACKAGED');
  expect(removed).toEqual([`${withKey} 720`]);
  expect(events).toEqual([['thumbnail_task', [1080, 720]]]);
});

test('reports about a video that was deleted are refused', async () => {
  const app = createVideoRouter({} as any, { updateStatus: async () => false } as any);
  expect((await app.request(`/${withKey}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"status":"PACKAGED"}' })).status).toBe(404);
});

test('a heartbeat keeps a step alive, and may tell how far it is', async () => {
  const touched: string[] = [];
  const app = createVideoRouter({} as any, { touch: async (id: string) => { touched.push(id); } } as any);
  for (const body of ['{}', '{"resolution":720,"done":0.5}', '']) expect((await app.request(`/${withKey}/heartbeat`, { method: 'POST', body })).status).toBe(200);
  expect((await app.request('/nonsense/heartbeat', { method: 'POST' })).status).toBe(404);
  expect(touched.length).toBe(3);
  expect(transcoding.describe(withKey, [720], []).percent).toBe(50);
});

test('the analyzer stores what it found, and the date apart from it', async () => {
  const stored: any = {};
  const app = createVideoRouter({} as any, {
    getVideo: async (id: string) => (id === withKey ? { id, metadata: { package: 'p' }, created_at: '2026-01-02T03:04:05Z' } : undefined),
    updateMetadata: async (_: string, m: any) => { stored.metadata = m; }, setFilmedAtIfEmpty: async (_: string, d: string) => { stored.date = d; },
  } as any);
  await app.request(`/${withKey}/metadata`, { method: 'POST', body: '{"width":640,"filmed_at":"2025-06-07"}' });
  expect(stored).toEqual({ metadata: { package: 'p', width: 640 }, date: '2025-06-07' });
  await app.request(`/${withKey}/filmed-at`, { method: 'POST', body: '{"filmed_at":null}' });
  expect(stored.date).toBe('2026-01-02');
  expect((await app.request(`/${withoutKey}/filmed-at`, { method: 'POST', body: '{}' })).status).toBe(404);
});

test('starts a stopped video again, but not one that waits for another', async () => {
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const events: string[] = [];
  let other = minutesAgo(1);
  const waiting = {
    getVideo: async () => ({ id: withKey, status: 'TRANSCODING', gcs_path: 'file:///x', metadata: {}, created_at: minutesAgo(90), updated_at: minutesAgo(60) }),
    getHistory: async () => [], updateStatus: async () => true,
    getLastActive: async () => [{ id: withoutKey, updated_at: other }, { id: withKey, updated_at: minutesAgo(60) }],
  };
  const app = createVideoRouter({} as any, waiting as any, { publishEvent: async (topic: string) => { events.push(topic); } } as any);
  await app.request(`/${withKey}`);
  expect(events).toEqual([]);
  other = minutesAgo(6);
  await app.request(`/${withKey}`);
  expect(events).toEqual(['video_uploaded']);
});
