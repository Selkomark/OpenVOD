import { Hono } from 'hono';
import type { WatchingController } from '../controllers/WatchingController';
import { body, prepare } from './answers';

/** Positions, moments and playlists. Mounted at /api. */
export function createWatchingRouter(watching: WatchingController) {
  const router = prepare(new Hono());
  const done = { success: true };

  router.put('/videos/:id/position', async (c) => c.json(await watching.setPosition(c.req.param('id'), await body(c))));
  router.put('/videos/:id/watched', async (c) => c.json(await watching.setWatched(c.req.param('id'), await body(c))));

  router.get('/videos/:id/moments', async (c) => c.json(await watching.moments(c.req.param('id'))));
  router.post('/videos/:id/moments', async (c) => c.json(await watching.addMoment(c.req.param('id'), await body(c))));
  router.delete('/moments/:id', async (c) => { await watching.removeMoment(c.req.param('id')); return c.json(done); });

  router.get('/playlists', async (c) => c.json(await watching.listPlaylists()));
  router.post('/playlists', async (c) => c.json(await watching.createPlaylist(await body(c))));
  router.patch('/playlists/:id', async (c) => { await watching.renamePlaylist(c.req.param('id'), await body(c)); return c.json(done); });
  router.delete('/playlists/:id', async (c) => { await watching.removePlaylist(c.req.param('id')); return c.json(done); });
  router.post('/playlists/:id/videos', async (c) => { await watching.addToPlaylist(c.req.param('id'), await body(c)); return c.json(done); });
  router.post('/playlists/:id/videos/remove', async (c) => { await watching.removeFromPlaylist(c.req.param('id'), await body(c)); return c.json(done); });
  router.put('/playlists/:id/order', async (c) => { await watching.orderPlaylist(c.req.param('id'), await body(c)); return c.json(done); });

  return router;
}
