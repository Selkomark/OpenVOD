import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { FFmpegAdapter } from './FFmpegAdapter';

let folder = '';
beforeAll(async () => { folder = await mkdtemp(path.join(tmpdir(), 'pictures-')); });
afterAll(() => rm(folder, { recursive: true, force: true }));

test('makes 20 pictures in every size of an upright video', async () => {
  const film = path.join(folder, 'film.mp4');
  await Bun.$`ffmpeg -v error -f lavfi -i testsrc=size=180x320:rate=24:duration=10 -c:v libx264 ${film}`.quiet();
  const sizes = [144, 90].map(resolution => ({ resolution, folder: path.join(folder, `${resolution}p`) }));
  await Promise.all(sizes.map(s => mkdir(s.folder)));
  await new FFmpegAdapter().extractThumbnailSequences(film, sizes, 3, 20);
  for (const { resolution, folder: made } of sizes) {
    expect((await readdir(made)).sort()).toEqual(Array.from({ length: 20 }, (_, i) => `${String(i + 1).padStart(2, '0')}.jpeg`));
    const width = await Bun.$`ffprobe -v error -show_entries stream=width -of csv=p=0 ${path.join(made, '20.jpeg')}`.text();
    expect(Number(width)).toBe(resolution);
  }
}, 30_000);
