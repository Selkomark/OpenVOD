/**
 * Draws icon.svg as PNGs and writes them into index.html and public/manifest.webmanifest:
 *   bun run icon
 * They are inside those files because browsers load icons without cookies. Behind a sign-in page they would get that page.
 */
import { deflateSync } from 'node:zlib';
import { Resvg } from '@resvg/resvg-js';

const COLOUR = '#1c141f';
const here = (path: string) => Bun.file(new URL(path, import.meta.url));
const svg = await here('icon.svg').text();

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(Bun.hash.crc32(body));
  return Buffer.concat([length, body, check]);
}

/** As a PNG without transparency, which iOS would fill with black */
function draw(size: number) {
  const { pixels } = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render();
  const rows = Buffer.alloc(size * (1 + size * 3)); // Every row starts with its filter: 0, none
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) pixels.copy(rows, y * (1 + size * 3) + 1 + x * 3, (y * size + x) * 4, (y * size + x) * 4 + 3);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2], 8); // 8 bits for each of red, green and blue
  const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  console.log(`${size}x${size}: ${png.length} bytes`);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const page = await here('../index.html').text();
const link = /(<link rel="apple-touch-icon"[^>]* href=")[^"]*/;
if (!link.test(page)) throw new Error('index.html has no link to an apple-touch-icon');
await Bun.write(here('../index.html'), page.replace(link, (_, start) => start + draw(180)));

await Bun.write(here('../public/manifest.webmanifest'), `${JSON.stringify({
  id: '/',
  name: 'OpenVOD',
  short_name: 'OpenVOD',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: COLOUR,
  theme_color: COLOUR,
  // The logo stays inside the circle that Android may cut out
  icons: [192, 512].map(size => ({ src: draw(size), sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' })),
}, null, 2)}\n`);
