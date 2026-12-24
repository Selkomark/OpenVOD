import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { StorageAdapter } from '../adapters/StorageAdapter';
import { LibraryController } from '../controllers/LibraryController';
import { WatchingController } from '../controllers/WatchingController';
import { PlaylistRepository } from '../repositories/PlaylistRepository';
import { VideoRepository } from '../repositories/VideoRepository';
import { WatchingRepository } from '../repositories/WatchingRepository';
import { LibraryService } from '../services/LibraryService';
import { PlaylistService } from '../services/PlaylistService';
import { judgePosition, WatchingService } from '../services/WatchingService';
import { createTestDatabase, testDatabaseUrl } from '../testing/database';
import { createLibraryRouter } from './LibraryRouter';
import { createWatchingRouter } from './WatchingRouter';

const NOBODY = '00000000-0000-4000-8000-000000000000';

test('near the end counts as watched, and the first seconds as not started', () => {
  expect(judgePosition(300, 600)).toEqual({ position: 300, finished: false });
  expect(judgePosition(569, 600).finished).toBe(false);
  expect(judgePosition(571, 600)).toEqual({ position: 0, finished: true });
  expect(judgePosition(9, 600).position).toBe(0);
  // Of a short video the last 30 seconds are most of it
  expect(judgePosition(15, 20)).toEqual({ position: 15, finished: false });
  expect(judgePosition(19.5, 20).finished).toBe(true);
  expect(judgePosition(2, 20).position).toBe(2);
  expect(judgePosition(1e5)).toEqual({ position: 1e5, finished: false });
});

describe.skipIf(!testDatabaseUrl)('watching', () => {
  let test_db: Awaited<ReturnType<typeof createTestDatabase>>;
  let videos: VideoRepository, app: Hono, a: string, b: string, c: string;

  const call = async (method: string, url: string, body?: unknown) => {
    const res = await app.request(`/api${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
  };
  const add = async (filename: string) => {
    const { id } = await videos.createVideo({ filename, gcs_path: '', size_bytes: '7', metadata: { duration: 600 } });
    await videos.updateStatus(id, 'PUBLISHED');
    return id;
  };
  const listed = async (id: string) => (await call('GET', '/videos')).body.find((v: any) => v.id === id);
  const playlists = async () => (await call('GET', '/playlists')).body;

  beforeAll(async () => {
    test_db = await createTestDatabase();
    const watching = new WatchingRepository(test_db.db);
    videos = new VideoRepository(test_db.db);
    app = new Hono();
    app.route('/api', createLibraryRouter(new LibraryController(new LibraryService(videos, new StorageAdapter('/nowhere'), undefined, watching))));
    app.route('/api', createWatchingRouter(new WatchingController(new WatchingService(videos, watching), new PlaylistService(new PlaylistRepository(test_db.db)))));
  });
  afterAll(() => test_db.close());
  beforeEach(async () => { a = await add('a.mp4'); b = await add('b.mp4'); c = await add('c.mp4'); });
  afterEach(async () => {
    await test_db.db.deleteFrom('playlists').execute();
    await test_db.db.deleteFrom('videos').execute();
    await test_db.db.deleteFrom('purged_videos').execute();
  });

  test('another device goes on where the last one stopped', async () => {
    expect((await listed(a)).watch).toEqual({ position: 0, device: '', watched: false, updated_at: null });
    await call('PUT', `/videos/${a}/position`, { position: 100, device: 'Mac' });
    expect((await call('PUT', `/videos/${a}/position`, { position: 300.5, device: 'iPhone' })).status).toBe(200);
    expect((await listed(a)).watch).toMatchObject({ position: 300.5, device: 'iPhone', watched: false });
    expect((await listed(b)).watch.position).toBe(0);
  });

  test('a video is watched at its end, stays so when watched again, and can be marked by hand', async () => {
    await call('PUT', `/videos/${a}/position`, { position: 599, device: 'Mac' });
    expect((await listed(a)).watch).toMatchObject({ position: 0, watched: true });
    await call('PUT', `/videos/${a}/position`, { position: 200, device: 'Mac' });
    expect((await listed(a)).watch).toMatchObject({ position: 200, watched: true });
    expect((await call('PUT', `/videos/${a}/watched`, { watched: false })).body).toMatchObject({ position: 0, watched: false });
    expect((await call('PUT', `/videos/${b}/watched`, { watched: true })).body).toMatchObject({ position: 0, watched: true });
  });

  test('refuses positions and videos that do not exist', async () => {
    for (const body of [null, {}, { position: -1, device: '' }, { position: '5', device: '' }, { position: 5, device: 'x'.repeat(31) }]) expect((await call('PUT', `/videos/${a}/position`, body)).status).toBe(400);
    expect((await call('PUT', `/videos/${NOBODY}/position`, { position: 5, device: '' })).status).toBe(404);
    expect((await call('PUT', '/videos/nope/watched', { watched: true })).status).toBe(404);
  });

  test('moments are listed by their time, and can be removed', async () => {
    const { body: jump } = await call('POST', `/videos/${a}/moments`, { at: 192, name: ' The jump ' });
    await call('POST', `/videos/${a}/moments`, { at: 0, name: 'Start' });
    expect((await call('GET', `/videos/${a}/moments`)).body.map((m: any) => [m.at, m.name])).toEqual([[0, 'Start'], [192, 'The jump']]);
    expect((await call('GET', `/videos/${b}/moments`)).body).toEqual([]);
    expect((await call('DELETE', `/moments/${jump.id}`)).status).toBe(200);
    expect((await call('DELETE', `/moments/${jump.id}`)).status).toBe(404);
    expect((await call('GET', `/videos/${a}/moments`)).body).toHaveLength(1);
    expect((await call('POST', `/videos/${a}/moments`, { at: 5, name: '  ' })).status).toBe(400);
    expect((await call('POST', `/videos/${NOBODY}/moments`, { at: 5, name: 'x' })).status).toBe(404);
  });

  test('playlists are made, renamed and deleted, and never touch the videos', async () => {
    const { body: trips } = await call('POST', '/playlists', { name: ' Trips ', ids: [b, a] });
    await call('POST', '/playlists', { name: 'Empty' });
    expect(await playlists()).toMatchObject([{ id: trips.id, name: 'Trips', video_ids: [b, a] }, { name: 'Empty', video_ids: [] }]);
    await call('PATCH', `/playlists/${trips.id}`, { name: 'Travel' });
    expect((await playlists())[0].name).toBe('Travel');
    await call('DELETE', `/playlists/${trips.id}`);
    expect((await playlists()).map((p: any) => p.name)).toEqual(['Empty']);
    expect((await call('GET', '/videos')).body).toHaveLength(3);
    expect((await call('PATCH', `/playlists/${trips.id}`, { name: 'x' })).status).toBe(404);
    expect((await call('DELETE', '/playlists/nope')).status).toBe(404);
    expect((await call('POST', '/playlists', { name: ' ' })).status).toBe(400);
  });

  test('videos are added at the end once, ordered and removed', async () => {
    const { body: { id } } = await call('POST', '/playlists', { name: 'P' });
    const ids = async () => (await playlists())[0].video_ids;
    await call('POST', `/playlists/${id}/videos`, { ids: [a, NOBODY] });
    await call('POST', `/playlists/${id}/videos`, { ids: [c, a, b] });
    expect(await ids()).toEqual([a, c, b]);
    await call('PUT', `/playlists/${id}/order`, { ids: [b, a, c] });
    expect(await ids()).toEqual([b, a, c]);
    // Another device did not know of the last one yet
    await call('PUT', `/playlists/${id}/order`, { ids: [a, b, NOBODY] });
    expect(await ids()).toEqual([a, b, c]);
    await call('POST', `/playlists/${id}/videos/remove`, { ids: [a] });
    expect(await ids()).toEqual([b, c]);
    expect((await call('POST', `/playlists/${NOBODY}/videos`, { ids: [a] })).status).toBe(404);
    expect((await call('POST', `/playlists/${id}/videos`, { ids: [] })).status).toBe(400);
  });

  test('a video in the trash leaves its playlists, comes back to its place, and is gone after a purge', async () => {
    await call('POST', '/playlists', { name: 'P', ids: [a, b, c] });
    await call('POST', `/videos/${b}/moments`, { at: 1, name: 'x' });
    await call('POST', '/trash', { ids: [b] });
    expect((await playlists())[0].video_ids).toEqual([a, c]);
    await call('POST', '/trash/restore', { ids: [b] });
    expect((await playlists())[0].video_ids).toEqual([a, b, c]);
    await call('POST', '/trash', { ids: [b] });
    await videos.purge({ ids: [b] });
    expect((await playlists())[0].video_ids).toEqual([a, c]);
    expect((await call('GET', `/videos/${b}/moments`)).status).toBe(404);
  });
});
