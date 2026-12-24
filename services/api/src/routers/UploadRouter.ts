import { Hono } from 'hono';
import { MAX_PIECE, UploadError, type UploadService } from '../services/UploadService';

export function createUploadRouter(uploads: UploadService) {
  const router = new Hono();

  router.onError((err, c) => {
    if (err instanceof UploadError) return c.json({ error: err.message, offset: err.offset }, err.status);
    console.error('Upload failed:', err);
    return c.json({ error: 'The upload could not be stored' }, 500);
  });

  router.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  router.post('/', async (c) => {
    const { filename, size, type } = await c.req.json().catch(() => ({}));
    return c.json(await uploads.create(filename, size, type), 201);
  });

  router.get('/:id', async (c) => c.json(await uploads.status(c.req.param('id'))));

  router.patch('/:id', async (c) => {
    const offset = c.req.header('Upload-Offset') ?? '';
    if (!/^\d{1,12}$/.test(offset)) throw new UploadError(400, 'Invalid position');
    if (Number(c.req.header('Content-Length')) > MAX_PIECE) throw new UploadError(413, 'The piece is too large');
    return c.json(await uploads.append(c.req.param('id'), Number(offset), new Uint8Array(await c.req.arrayBuffer())));
  });

  router.post('/:id/finish', async (c) => c.json(await uploads.finish(c.req.param('id'))));

  router.delete('/:id', async (c) => {
    await uploads.cancel(c.req.param('id'));
    return c.json({ success: true });
  });

  return router;
}
