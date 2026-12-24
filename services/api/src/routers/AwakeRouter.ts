import { Hono } from 'hono';
import type { AwakeController } from '../controllers/AwakeController';
import { body, prepare } from './answers';

/** Keeping the server awake. Mounted at /api. */
export function createAwakeRouter(awake: AwakeController) {
  const router = prepare(new Hono());

  router.get('/awake', async (c) => c.json(await awake.show()));
  router.put('/awake', async (c) => c.json(await awake.set(await body(c))));
  // Called by keep-awake/keep-awake.sh on the server
  router.post('/awake/report', async (c) => c.json(await awake.report(await body(c))));

  return router;
}
