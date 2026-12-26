import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { Hono } from 'hono';
import { StorageAdapter } from '../adapters/StorageAdapter';
import { LibraryController } from '../controllers/LibraryController';
import { VideoRepository } from '../repositories/VideoRepository';
import { LibraryService } from '../services/LibraryService';
import { createTestDatabase, testDatabaseUrl } from '../testing/database';
import { onlyFromOwnPages } from './answers';
import { createLibraryRouter } from './LibraryRouter';

const DAY = 24 * 60 * 60 * 1000;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe.skipIf(!testDatabaseUrl)('library', () => {
  let test_db: Awaited<ReturnType<typeof createTestDatabase>>;
  let videos: VideoRepository, root: string, library: LibraryService, app: Hono;

  beforeAll(async () => { test_db = await createTestDatabase(); videos = new VideoRepository(test_db.db); });
  afterAll(() => test_db.close());
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'library-'));
    library = new LibraryService(videos, new StorageAdapter(root));
    app = new Hono();
    app.use('/api/*', onlyFromOwnPages);
    app.route('/api', createLibraryRouter(new LibraryController(library)));
  });
  afterEach(async () => {
    await test_db.db.deleteFrom('videos').execute();
    await test_db.db.deleteFrom('purged_videos').execute();
    await fs.rm(root, { recursive: true });
  });

  const call = async (method: string, url: string, body?: unknown, headers = {}) => {
    const raw = body instanceof Uint8Array;
    const res = await app.request(`/api${url}`, { method, headers, body: raw ? body as BodyInit : body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
  };
  const add = async (filename = 'Lake.clip.MOV', status: any = 'PUBLISHED') => {
    const { id } = await videos.createVideo({ filename, gcs_path: '', size_bytes: '7', metadata: { target_resolutions: [1080, 720, 360, 144], drm_key: 'secret' } as any });
    await videos.updateStatus(id, status);
    await write(`ingest/${id}.mov`);
    await write(`packaged/${id}/0123456789abcdef/master.m3u8`);
    return id;
  };
  const write = async (file: string) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), 'content');
  };
  const exists = (file: string) => fs.access(path.join(root, file)).then(() => true, () => false);

  test('a new video is called like its file, and is listed without its key or its path', async () => {
    const id = await add();
    const { body: [video] } = await call('GET', '/videos');
    expect(video).toMatchObject({ id, title: 'Lake.clip', filename: 'Lake.clip.MOV', description: '', cover_url: `/storage/thumbnails/${id}/360p/01.jpeg`, cover_large_url: `/storage/thumbnails/${id}/720p/01.jpeg` });
    expect(video.filmed_at).toBe(new Date().toISOString().slice(0, 10));
    expect(JSON.stringify(video)).not.toMatch(/secret|gcs_path/);
  });

  test('videos that are processed or failed are listed with their step and the reason', async () => {
    await add('a.mp4', 'TRANSCODING');
    const failed = await add('b.mp4', 'TRANSCODING');
    await videos.updateStatus(failed, 'ERROR', 'The 720p version could not be made.');
    const { body } = await call('GET', '/videos');
    expect(body.map((v: any) => [v.title, v.progress.step, v.progress.failure, v.progress.percent, v.cover_url])).toEqual([
      ['b', 'TRANSCODING', 'The 720p version could not be made.', undefined, null], ['a', 'TRANSCODING', undefined, 0, null],
    ]);
  });

  test('knows which videos a worker was last busy with, without those that only wait to start', async () => {
    const first = await add('a.mp4', 'TRANSCODING');
    const second = await add('b.mp4', 'PACKAGING');
    await add('c.mp4', 'UPLOADED');
    await videos.touch(first);
    expect((await videos.getLastActive()).map(v => v.id)).toEqual([first, second]);
  });

  test('changes the texts and the date, and leaves files alone', async () => {
    const id = await add();
    const change = { title: '  First swim ', description: 'Cold.\nVery.', filmed_at: '2026-06-06' };
    expect((await call('PATCH', `/videos/${id}`, change)).status).toBe(200);
    expect((await call('GET', '/videos')).body[0]).toMatchObject({ title: 'First swim', description: 'Cold.\nVery.', filmed_at: '2026-06-06', filename: 'Lake.clip.MOV' });
    expect(await exists(`ingest/${id}.mov`)).toBe(true);
    // Editing is no sign of life of a worker
    const before = (await videos.getVideo(id))!.updated_at;
    await call('PATCH', `/videos/${id}`, { title: 'Other' });
    expect((await videos.getVideo(id))!.updated_at).toEqual(before);
  });

  test('refuses impossible changes', async () => {
    const id = await add();
    for (const change of [{ title: ' ' }, { title: 'x'.repeat(201) }, { filmed_at: '2026-02-30' }, { filmed_at: '3000-01-01' }, { filmed_at: 'June' }, { cover: '21' }, { cover: '00' }, { cover: '../1' }, { status: 'ERROR' }, null]) {
      expect((await call('PATCH', `/videos/${id}`, change)).status).toBe(400);
    }
    expect((await call('PATCH', '/videos/nonsense', { title: 'x' })).status).toBe(404);
    expect((await call('PATCH', `/videos/${crypto.randomUUID()}`, { title: 'x' })).status).toBe(404);
  });

  test('the date in a file counts once, and never replaces one from the visitor', async () => {
    const [read, unread, edited] = [await add(), await add(), await add()];
    await library.setFilmedAt(read, '2025-05-05');
    await library.setFilmedAt(read, '2024-04-04');
    await library.setFilmedAt(unread, 'nonsense');
    await call('PATCH', `/videos/${edited}`, { filmed_at: '2020-01-01' });
    await library.setFilmedAt(edited, '2025-05-05');
    const dates = Object.fromEntries((await call('GET', '/videos')).body.map((v: any) => [v.id, v.filmed_at]));
    expect(dates).toEqual({ [read]: '2025-05-05', [unread]: new Date().toISOString().slice(0, 10), [edited]: '2020-01-01' });
  });

  test('a cover is another frame or an own picture, of which one is kept', async () => {
    const id = await add();
    const cover = async () => (await call('GET', '/videos')).body[0].cover_url;
    await call('PATCH', `/videos/${id}`, { cover: '07' });
    expect(await cover()).toBe(`/storage/thumbnails/${id}/360p/07.jpeg`);
    expect((await call('PUT', `/videos/${id}/cover`, new TextEncoder().encode('<svg/>'))).status).toBe(400);
    expect((await call('PUT', `/videos/${id}/cover`, new Uint8Array(10 * 1024 * 1024 + 1))).status).toBe(413);
    await call('PUT', `/videos/${id}/cover`, JPEG);
    const first = await cover();
    await call('PUT', `/videos/${id}/cover`, JPEG);
    expect(await cover()).toMatch(new RegExp(`^/storage/covers/${id}/[0-9a-f]{16}\\.jpg$`));
    expect(await cover()).not.toBe(first);
    expect((await fs.readdir(path.join(root, 'covers', id))).length).toBe(1);
    await call('PATCH', `/videos/${id}`, { cover: null });
    expect(await cover()).toBe(`/storage/thumbnails/${id}/360p/01.jpeg`);
    expect(await fs.readdir(path.join(root, 'covers', id))).toEqual([]);
  });

  test('the trash hides a video, keeps its files and gives it back', async () => {
    const [id, other] = [await add(), await add()];
    expect((await call('POST', '/trash', { ids: [id] })).body).toEqual({ ids: [id] });
    expect((await call('GET', '/videos')).body.map((v: any) => v.id)).toEqual([other]);
    const { body: [trashed] } = await call('GET', '/trash');
    expect(trashed.id).toBe(id);
    expect(Date.parse(trashed.purge_at) - Date.parse(trashed.deleted_at)).toBe(30 * DAY);
    expect(await exists(`ingest/${id}.mov`)).toBe(true);
    // Moving it there again does not start the 30 days again
    expect((await call('POST', '/trash', { ids: [id] })).body).toEqual({ ids: [] });
    expect((await call('POST', '/trash/restore', { ids: [id] })).body).toEqual({ ids: [id] });
    expect((await call('GET', '/trash')).body).toEqual([]);
  });

  test('deletes for ever only what is in the trash, with its files', async () => {
    const [id, other] = [await add(), await add()];
    await call('POST', '/trash', { ids: [id] });
    expect((await call('POST', '/trash/purge', { ids: [id, other] })).body).toEqual({ ids: [id] });
    expect([await exists(`ingest/${id}.mov`), await exists(`packaged/${id}`)]).toEqual([false, false]);
    expect([await exists(`ingest/${other}.mov`), await exists(`packaged/${other}`)]).toEqual([true, true]);
    expect((await call('GET', '/videos')).body.map((v: any) => v.id)).toEqual([other]);
    expect(await videos.getHistory(id)).toEqual([]);
  });

  test('refuses lists that are empty or hold anything but ids', async () => {
    const id = await add();
    for (const url of ['/trash', '/trash/restore', '/trash/purge']) {
      for (const bad of [undefined, {}, { ids: [] }, { ids: ['../..'] }, { ids: [id, '*'] }, { ids: id }]) expect((await call('POST', url, bad)).status).toBe(400);
    }
    expect((await call('GET', '/videos')).body.length).toBe(1);
  });

  test('empties the trash after 30 days, not before', async () => {
    const [old, recent, kept] = [await add(), await add(), await add()];
    const now = Date.now();
    await videos.moveToTrash([old], new Date(now - 30 * DAY - 1000));
    await videos.moveToTrash([recent], new Date(now - 30 * DAY + 60_000));
    expect(await library.emptyExpired(now)).toEqual([old]);
    expect(await exists(`ingest/${old}.mov`)).toBe(false);
    expect([await exists(`ingest/${recent}.mov`), await exists(`ingest/${kept}.mov`)]).toEqual([true, true]);
  });

  test('files that a worker writes after its video was deleted go as well, and its reports change nothing', async () => {
    const [id, other] = [await add('a.mp4', 'TRANSCODING'), await add()];
    await call('POST', '/trash', { ids: [id] });
    await call('POST', '/trash/purge', { ids: [id] });
    await write(`transcoded/${id}/720p.mp4`);
    expect(await videos.updateStatus(id, 'TRANSCODED')).toBe(false);
    expect(await videos.markRenditionComplete(id, 720)).toBe(false);
    await library.sweepPurged();
    expect([await exists(`transcoded/${id}`), await exists(`ingest/${other}.mov`)]).toEqual([false, true]);
    expect((await videos.getPurged()).length).toBe(1);
    await library.sweepPurged(Date.now() + 3 * DAY);
    expect(await videos.getPurged()).toEqual([]);
  });

  test('keeps one converted file after packaging, the largest up to 1080p', async () => {
    const id = await add();
    for (const size of [2160, 1440, 1080, 720, 144]) await write(`transcoded/${id}/${size}p.mp4`);
    await library.removeUnneededConverted(id);
    expect(await fs.readdir(path.join(root, 'transcoded', id))).toEqual(['1080p.mp4']);
    await library.removeUnneededConverted(id);
    expect(await fs.readdir(path.join(root, 'transcoded', id))).toEqual(['1080p.mp4']);
  });

  test('names the leftovers of videos that play, and removes them only when told to', async () => {
    const [ready, busy, unpackaged, gone] = [await add(), await add('b.mp4', 'TRANSCODING'), await add(), await add()];
    for (const id of [ready, busy, gone]) await videos.updateMetadata(id, { package: '0123456789abcdef' });
    await fs.rm(path.join(root, 'packaged', gone), { recursive: true });
    for (const id of [ready, busy, unpackaged, gone]) for (const size of [1080, 720]) await write(`transcoded/${id}/${size}p.mp4`);
    expect(await library.unneededConverted()).toEqual([{ id: ready, keep: 1080, remove: [720], bytes: 7 }]);
    expect(await exists(`transcoded/${ready}/720p.mp4`)).toBe(true);
    await library.removeUnneededConverted(ready);
    expect(await library.unneededConverted()).toEqual([]);
  });

  test('downloads the original and the copy, in parts too, and lets no cache keep them', async () => {
    const id = await add('Lake "1"; ä.MOV');
    await write(`transcoded/${id}/720p.mp4`);
    await write(`transcoded/${id}/1080p.mp4`);
    await call('PATCH', `/videos/${id}`, { title: 'First/swim: ä' });
    const get = (kind: string, headers = {}) => app.request(`/api/videos/${id}/${kind}`, { headers });

    const copy = await get('download');
    expect([copy.status, copy.headers.get('content-type'), copy.headers.get('cache-control'), await copy.text()]).toEqual([200, 'video/mp4', 'private, no-store', 'content']);
    expect(copy.headers.get('content-disposition')).toBe(`attachment; filename="First swim_ _.mp4"; filename*=UTF-8''First%20swim_%20%C3%A4.mp4`);
    expect((await get('original')).headers.get('content-disposition')).toContain(`filename*=UTF-8''Lake%20_1__%20%C3%A4.MOV`);

    const part = await get('download', { Range: 'bytes=2-4' });
    expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, 'bytes 2-4/7', 'nte']);
    expect(await (await get('download', { Range: 'bytes=-2' })).text()).toBe('nt');
    expect(await (await get('download', { Range: 'bytes=5-' })).text()).toBe('nt');
    const beyond = await get('download', { Range: 'bytes=7-' });
    expect([beyond.status, beyond.headers.get('content-range')]).toEqual([416, 'bytes */7']);
    // Continues only the same file
    const tag = copy.headers.get('etag')!;
    expect((await get('download', { Range: 'bytes=2-', 'If-Range': tag })).status).toBe(206);
    expect((await get('download', { Range: 'bytes=2-', 'If-Range': '"other"' })).status).toBe(200);
    expect((await app.request(`/api/videos/..%2F..%2Fx/download`)).status).toBe(404);
    expect((await app.request(`/api/videos/${await add('b.mp4', 'TRANSCODING')}/download`)).status).toBe(404);
  });

  test('deletes the original only of a video that plays without it', async () => {
    const [ready, busy, broken] = [await add(), await add('b.mp4', 'TRANSCODING'), await add()];
    for (const id of [ready, busy]) { await videos.updateMetadata(id, { package: '0123456789abcdef' }); await write(`transcoded/${id}/720p.mp4`); }
    const { body } = await call('POST', '/originals/delete', { ids: [ready, busy, broken] });
    expect(body).toEqual({ deleted: [ready], refused: [busy, broken] });
    expect(await Promise.all([ready, busy, broken].map(id => exists(`ingest/${id}.mov`)))).toEqual([false, true, true]);
    expect([await exists(`packaged/${ready}`), await exists(`transcoded/${ready}/720p.mp4`)]).toEqual([true, true]);
    expect((await app.request(`/api/videos/${ready}/original`)).status).toBe(404);
    expect((await call('GET', '/videos')).body.find((v: any) => v.id === ready).has_original).toBe(false);
  });

  test('tells what the disk is used for', async () => {
    const id = await add();
    const { body } = await call('GET', '/storage-use');
    expect(body.videos[id].original).toBe(7);
    expect(body.total.original).toBe(7);
    expect(body.disk.free).toBeGreaterThan(0);
  });

  test('another website can not change anything, but OpenVOD and its workers can', async () => {
    const id = await add();
    for (const site of ['cross-site', 'same-site']) expect((await call('POST', '/trash', { ids: [id] }, { 'Sec-Fetch-Site': site })).status).toBe(403);
    expect((await call('GET', '/videos', undefined, { 'Sec-Fetch-Site': 'cross-site' })).body.length).toBe(1);
    expect((await call('POST', '/trash', { ids: [id] }, { 'Sec-Fetch-Site': 'same-origin' })).body).toEqual({ ids: [id] });
  });

  test('the migrations can run on a database that already has their changes, and keep titles', async () => {
    const id = await add('a.b.mp4');
    await call('PATCH', `/videos/${id}`, { title: 'Mine' });
    const old = await add('old.mov');
    await test_db.pool.query(`UPDATE videos SET title = '' WHERE id = $1`, [old]);
    const migration = await import('../../migrations/0006_manage_videos');
    await migration.up(test_db.db);
    const titles = (await call('GET', '/videos')).body.map((v: any) => v.title).sort();
    expect(titles).toEqual(['Mine', 'old']);
  });
});
