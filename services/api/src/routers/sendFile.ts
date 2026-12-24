import { stat } from 'fs/promises';
import type { Context } from 'hono';

/** Sends a private file to save. It can be sent in parts, so that a broken download goes on where it stopped. */
export async function sendFile(c: Context, { path, name }: { path: string; name: string }) {
  const { size, mtimeMs } = await stat(path);
  const etag = `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`;
  const headers: Record<string, string> = {
    'Content-Type': /\.mov$/i.test(path) ? 'video/quicktime' : /\.(mp4|m4v)$/i.test(path) ? 'video/mp4' : 'application/octet-stream',
    'Content-Disposition': attachment(name),
    'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes',
    ETag: etag,
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('Range') ?? '');
  const ifRange = c.req.header('If-Range');
  if (!range || (!range[1] && !range[2]) || (ifRange && ifRange !== etag)) {
    return new Response(Bun.file(path), { headers: { ...headers, 'Content-Length': String(size) } });
  }

  // "-500" means the last 500 bytes
  const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}`, 'Cache-Control': 'private, no-store' } });
  return new Response(Bun.file(path).slice(from, to + 1), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': String(to - from + 1) },
  });
}

function attachment(name: string) {
  // Characters that are not allowed in file names on a Mac, on Windows or in this header
  const safe = name.replace(/[/\\]/g, ' ').replace(/[\u0000-\u001f:*?"<>|;]/g, '_').trim() || 'video';
  const encoded = encodeURIComponent(safe).replace(/['()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${safe.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encoded}`;
}
