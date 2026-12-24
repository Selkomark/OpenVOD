import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { FFmpegAdapter } from './FFmpegAdapter';

let folder = '';
beforeAll(async () => { folder = await mkdtemp(path.join(tmpdir(), 'transcoder-')); });
afterAll(() => rm(folder, { recursive: true, force: true }));

const run = async (...command: string[]) => {
  const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' });
  const [text, problem] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (await child.exited) throw new Error(problem);
  return text.trim();
};

/** A second of video with sound in this layout, converted. Gives the channels of the result. */
async function channelsAfter(layout: string, codec: string) {
  const [from, to] = [path.join(folder, `${layout}.mkv`), path.join(folder, `${layout}.mp4`)];
  await run('ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24:duration=1', '-f', 'lavfi', '-i', `anullsrc=channel_layout=${layout}:sample_rate=48000`, '-shortest', '-c:v', 'libx264', '-c:a', codec, from);
  await new FFmpegAdapter().transcodeVideo(from, to, 144);
  return run('ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name,channels,channel_layout', '-of', 'csv=p=0', to);
}

test('makes stereo of any sound, as browsers refuse some layouts with more channels', async () => {
  expect(await channelsAfter('5.1(side)', 'eac3')).toBe('aac,2,stereo');
  expect(await channelsAfter('mono', 'aac')).toBe('aac,2,stereo');
  expect(await channelsAfter('stereo', 'aac')).toBe('aac,2,stereo');
}, 30_000);
