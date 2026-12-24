import { Hono } from 'hono';
import type { SettingsController } from '../controllers/SettingsController';
import { body, prepare } from './answers';

/** Settings, and the second disk with copies of the originals. Mounted at /api. */
export function createSettingsRouter(settings: SettingsController) {
  const router = prepare(new Hono());

  router.get('/settings', async (c) => c.json(await settings.show()));
  router.put('/settings', async (c) => c.json(await settings.change(await body(c))));

  router.get('/second-disk', async (c) => c.json(await settings.secondDiskNow()));
  router.post('/second-disk/use', async (c) => c.json(await settings.useSecondDisk()));
  router.post('/second-disk/copy', async (c) => c.json(await settings.copy()));

  return router;
}
