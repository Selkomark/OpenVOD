import type { Context, Hono } from 'hono';
import { RequestError } from '../services/errors';

/** Turns errors into answers, and keeps answers out of caches */
export function prepare(router: Hono) {
  router.onError((err, c) => {
    if (err instanceof RequestError) return c.json({ error: err.message }, err.status);
    console.error('Request failed:', err);
    return c.json({ error: 'Something went wrong. Please try again.' }, 500);
  });
  router.use('*', async (c, next) => {
    await next();
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  });
  return router;
}

export const body = (c: Context): Promise<unknown> => c.req.json().catch(() => null);

/**
 * OpenVOD has no sign-in of its own, so another website open in the same browser must not be able to change or
 * delete anything. Browsers mark such requests; workers and scripts send no mark.
 */
export async function onlyFromOwnPages(c: Context, next: () => Promise<void>) {
  const from = c.req.header('Sec-Fetch-Site');
  const reads = ['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
  if (!reads && from && from !== 'same-origin' && from !== 'none') return c.json({ error: 'Not allowed from another website' }, 403);
  return next();
}
