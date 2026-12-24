import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { AwakeController } from '../controllers/AwakeController';
import { SettingsRepository } from '../repositories/SettingsRepository';
import { AwakeService, HELPER_GONE_AFTER } from '../services/AwakeService';
import { createTestDatabase, testDatabaseUrl } from '../testing/database';
import { onlyFromOwnPages } from './answers';
import { createAwakeRouter } from './AwakeRouter';

describe.skipIf(!testDatabaseUrl)('keeping the server awake', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let app: Hono, now: number;

  const call = async (method: string, url: string, body?: unknown, headers = {}) => {
    const res = await app.request(`/api${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any };
  };

  beforeAll(async () => { database = await createTestDatabase(); });
  afterAll(() => database.close());
  beforeEach(async () => {
    await database.db.deleteFrom('settings').execute();
    now = 1_000_000;
    app = new Hono();
    app.use('/api/*', onlyFromOwnPages);
    app.route('/api', createAwakeRouter(new AwakeController(new AwakeService(new SettingsRepository(database.db), () => now))));
  });

  test('is off until it is switched on, and the helper is told', async () => {
    expect((await call('GET', '/awake')).body).toEqual({ enabled: false, helper: null });
    expect((await call('POST', '/awake/report', { on_power: true, awake: false })).body).toEqual({ enabled: false });
    expect((await call('PUT', '/awake', { enabled: true })).body).toEqual({ enabled: true, helper: { on_power: true, awake: false } });
    expect((await call('POST', '/awake/report', { on_power: true, awake: true })).body).toEqual({ enabled: true });
    expect((await call('PUT', '/awake', { enabled: false })).body.enabled).toBe(false);
  });

  test('knows when the helper is gone', async () => {
    await call('POST', '/awake/report', { on_power: false, awake: false });
    now += HELPER_GONE_AFTER - 1;
    expect((await call('GET', '/awake')).body.helper).toEqual({ on_power: false, awake: false });
    now += 1;
    expect((await call('GET', '/awake')).body.helper).toBeNull();
  });

  test('refuses what makes no sense, and other websites', async () => {
    expect((await call('PUT', '/awake', { enabled: 'yes' })).status).toBe(400);
    expect((await call('PUT', '/awake')).status).toBe(400);
    expect((await call('POST', '/awake/report', { on_power: true })).status).toBe(400);
    expect((await call('PUT', '/awake', { enabled: true }, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect((await call('GET', '/awake')).body.enabled).toBe(false);
  });
});
