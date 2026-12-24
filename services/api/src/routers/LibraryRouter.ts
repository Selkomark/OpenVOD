import { Hono } from 'hono';
import type { LibraryController } from '../controllers/LibraryController';
import { body, prepare } from './answers';
import { sendFile } from './sendFile';

/** The library, the trash and what they use of the disk. Mounted at /api. */
export function createLibraryRouter(library: LibraryController) {
  const router = prepare(new Hono());

  router.get('/videos', async (c) => c.json(await library.list()));

  router.patch('/videos/:id', async (c) => {
    await library.edit(c.req.param('id'), await body(c));
    return c.json({ success: true });
  });

  router.put('/videos/:id/cover', async (c) => {
    await library.setCover(c.req.param('id'), new Uint8Array(await c.req.arrayBuffer()));
    return c.json({ success: true });
  });

  router.get('/trash', async (c) => c.json(await library.trash()));
  router.post('/trash', async (c) => c.json({ ids: await library.moveToTrash(await body(c)) }));
  router.post('/trash/restore', async (c) => c.json({ ids: await library.restore(await body(c)) }));
  router.post('/trash/purge', async (c) => c.json({ ids: await library.purge(await body(c)) }));

  router.get('/videos/:id/original', async (c) => sendFile(c, await library.original(c.req.param('id'))));
  router.get('/videos/:id/download', async (c) => sendFile(c, await library.copy(c.req.param('id'))));
  router.post('/originals/delete', async (c) => c.json(await library.deleteOriginals(await body(c))));

  router.get('/storage-use', async (c) => c.json(await library.storageUse()));

  return router;
}
