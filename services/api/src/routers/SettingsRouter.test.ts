import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { Hono } from 'hono';
import { SecondDiskAdapter } from '../adapters/SecondDiskAdapter';
import { StorageAdapter } from '../adapters/StorageAdapter';
import { LibraryController } from '../controllers/LibraryController';
import { SettingsController } from '../controllers/SettingsController';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { VideoRepository } from '../repositories/VideoRepository';
import { LibraryService } from '../services/LibraryService';
import { copyName, SecondDiskService } from '../services/SecondDiskService';
import { SettingsService } from '../services/SettingsService';
import { createTestDatabase, testDatabaseUrl } from '../testing/database';
import { createLibraryRouter } from './LibraryRouter';
import { createSettingsRouter } from './SettingsRouter';

test('copies have the name of the file, in a form that every disk takes', () => {
  expect(copyName({ id: 'x', filename: 'Lake: day 1.MOV' })).toBe('Lake_ day 1 (x).MOV');
  expect(copyName({ id: 'x', filename: '../../etc' })).toBe('_. (x).mp4');
  expect(copyName({ id: 'x', filename: '.hidden.mp4' })).toBe('hidden (x).mp4');
  expect(Buffer.byteLength(copyName({ id: 'x'.repeat(36), filename: `${'🌊'.repeat(200)}.mov` }))).toBeLessThan(250);
});

describe.skipIf(!testDatabaseUrl)('settings and the second disk', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let videos: VideoRepository, root: string, disk: string, service: SecondDiskService, app: Hono;

  const call = async (method: string, url: string, body?: unknown) => {
    const res = await app.request(`/api${url}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
  };
  const start = (folder: string | null = disk) => {
    const [storage, settings] = [new StorageAdapter(root), new SettingsRepository(database.db)];
    service = new SecondDiskService(folder ? new SecondDiskAdapter(folder) : undefined, videos, storage, settings);
    app = new Hono();
    app.route('/api', createLibraryRouter(new LibraryController(new LibraryService(videos, storage))));
    app.route('/api', createSettingsRouter(new SettingsController(new SettingsService(settings), service)));
  };
  const add = async (filename: string, content = filename) => {
    const { id } = await videos.createVideo({ filename, gcs_path: '', size_bytes: '7', metadata: {} });
    await videos.updateStatus(id, 'PUBLISHED');
    await fs.mkdir(path.join(root, 'ingest'), { recursive: true });
    await fs.writeFile(path.join(root, `ingest/${id}.mov`), content);
    return id;
  };
  const copies = () => fs.readdir(path.join(disk, 'originals')).then(files => files.sort(), () => []);
  const state = async () => (await call('GET', '/second-disk')).body;

  beforeAll(async () => { database = await createTestDatabase(); videos = new VideoRepository(database.db); });
  afterAll(() => database.close());
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'vod-'));
    disk = await fs.mkdtemp(path.join(os.tmpdir(), 'disk-'));
    start();
  });
  afterEach(async () => {
    await service.copySoon();
    for (const table of ['videos', 'purged_videos', 'settings'] as const) await database.db.deleteFrom(table).execute();
    for (const folder of [root, disk]) await fs.rm(folder, { recursive: true, force: true });
  });

  test('the highest quality is as filmed until another one is chosen', async () => {
    expect((await call('GET', '/settings')).body).toEqual({ highest_quality: null });
    expect((await call('PUT', '/settings', { highest_quality: 1080 })).body).toEqual({ highest_quality: 1080 });
    for (const wrong of [{ highest_quality: 1 }, { highest_quality: '720' }, {}, null]) expect((await call('PUT', '/settings', wrong)).status).toBe(400);
    expect((await call('GET', '/settings')).body).toEqual({ highest_quality: 1080 });
    expect((await call('PUT', '/settings', { highest_quality: null })).body).toEqual({ highest_quality: null });
  });

  test('does nothing without a folder', async () => {
    start(null);
    await add('a.mov');
    await service.copySoon();
    expect(await state()).toMatchObject({ state: 'off', copied: 0, waiting: 1, disk: null });
    expect((await call('POST', '/second-disk/use')).status).toBe(409);
  });

  test('copies nothing before the visitor has agreed to the folder, and then every original', async () => {
    const [a, b] = [await add('a.mov'), await add('b.mov')];
    await service.copySoon();
    expect(await state()).toMatchObject({ state: 'new', waiting: 2 });
    expect(await fs.readdir(disk)).toEqual([]);

    expect((await call('POST', '/second-disk/use')).body.state).toBe('ready');
    await service.copySoon();
    expect(await copies()).toEqual([`a (${a}).mov`, `b (${b}).mov`]);
    expect(await fs.readFile(path.join(disk, 'originals', `a (${a}).mov`), 'utf8')).toBe('a.mov');
    expect(await state()).toMatchObject({ copied: 2, waiting: 0, copying: null, error: null });
    expect((await call('GET', '/videos')).body[0].copied_at).toBeTruthy();
  });

  test('writes nothing when the disk is not connected, also when its folder is there and empty', async () => {
    await call('POST', '/second-disk/use');
    await service.copySoon();
    await fs.rm(disk, { recursive: true });
    await add('a.mov');
    await service.copySoon();
    expect((await state()).state).toBe('missing');
    await fs.mkdir(disk);
    await service.copySoon();
    expect((await state()).state).toBe('missing');
    expect(await fs.readdir(disk)).toEqual([]);
    // Another disk of OpenVOD is another disk
    await fs.writeFile(path.join(disk, '.vod-second-disk'), 'other');
    expect((await state()).state).toBe('missing');
  });

  test('copies again what is gone or broken on the second disk', async () => {
    const id = await add('a.mov');
    await call('POST', '/second-disk/use');
    await service.copySoon();
    const copy = path.join(disk, 'originals', `a (${id}).mov`);
    await fs.writeFile(copy, 'a');
    await service.copySoon();
    expect(await fs.readFile(copy, 'utf8')).toBe('a.mov');
    await fs.rm(copy);
    await service.copySoon();
    expect(await copies()).toHaveLength(1);
  });

  test('a copy stays when the video or its original is deleted', async () => {
    const id = await add('a.mov');
    await call('POST', '/second-disk/use');
    await service.copySoon();
    await call('POST', '/trash', { ids: [id] });
    await call('POST', '/trash/purge', { ids: [id] });
    await service.copySoon();
    expect(await copies()).toEqual([`a (${id}).mov`]);
    expect(await fs.readdir(path.join(root, 'ingest'))).toEqual([]);
  });

  test('a file that fails does not stop the others, and leaves nothing behind', async () => {
    const [broken, fine] = [await add('broken.mov'), await add('fine.mov')];
    await fs.mkdir(path.join(disk, 'originals', `broken (${broken}).mov`), { recursive: true });
    await call('POST', '/second-disk/use');
    await service.copySoon();
    expect((await copies()).filter(f => f.endsWith('.part'))).toEqual([]);
    expect(await copies()).toContain(`fine (${fine}).mov`);
    expect(await state()).toMatchObject({ copied: 1, waiting: 1 });
    expect((await state()).error).toContain('could not be copied');
  });
});
