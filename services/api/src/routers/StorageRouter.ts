import { Hono } from 'hono';

const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

// What visitors may load, and how long it may be kept. Uploads and converted files are not in the list.
const RULES: [RegExp, string][] = [
  // Encrypted, and never changed: each packaging has its own folder. So a CDN may keep them.
  [new RegExp(`^/packaged/${ID}/[0-9a-f]{16}/[a-z0-9]+/[a-z0-9]+\\.mp4$`), 'public, max-age=31536000, immutable'],
  [new RegExp(`^/packaged/${ID}/(?:[0-9a-f]{16}/)?[a-z0-9]+\\.(?:m3u8|mpd)$`), 'no-cache'],
  // Packaged before each packaging had its own folder
  [new RegExp(`^/packaged/${ID}/[a-z0-9]+\\.mp4$`), 'no-cache'],
  // Not encrypted, so only the visitor's own browser keeps them
  [new RegExp(`^/thumbnails/${ID}/\\d+p/\\d+\\.jpeg$`), 'private, max-age=86400'],
  [new RegExp(`^/covers/${ID}/[0-9a-f]{16}\\.jpg$`), 'private, max-age=86400'],
];

export function createStorageRouter(storageRoot: string) {
  const router = new Hono();

  router.get('/*', async (c) => {
    const file = new URL(c.req.url).pathname.replace(/^\/storage/, '');
    const cache = RULES.find(([path]) => path.test(file))?.[1];
    const content = Bun.file(storageRoot + file);
    if (!cache || !(await content.exists())) return c.json({ error: 'Not found' }, 404, { 'Cache-Control': 'no-store' });
    return new Response(content, { headers: { 'Cache-Control': cache } });
  });

  return router;
}
