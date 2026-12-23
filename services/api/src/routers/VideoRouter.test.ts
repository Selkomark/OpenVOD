import { expect, test } from 'bun:test';
import { createVideoRouter } from './VideoRouter';

const withKey = '11111111-1111-4111-8111-111111111111';
const withoutKey = '22222222-2222-4222-8222-222222222222';
const videos: Record<string, any> = {
  [withKey]: { metadata: { drm_key: '000102030405060708090a0b0c0d0eff' } },
  [withoutKey]: { metadata: null },
};
const asked: string[] = [];
const repo = { getVideo: async (id: string) => { asked.push(id); return videos[id]; } };
const router = createVideoRouter({} as any, repo as any);

test('gives native HLS players the raw 16 bytes of the key', async () => {
  const res = await router.request(`/${withKey}/drm-key`);
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('application/octet-stream');
  expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 255]);
});

test('answers 404 for a video without a key and for an unknown video', async () => {
  expect((await router.request(`/${withoutKey}/drm-key`)).status).toBe(404);
  expect((await router.request('/33333333-3333-4333-8333-333333333333/drm-key')).status).toBe(404);
});

test('answers 404 for a malformed id without asking the database', async () => {
  asked.length = 0;
  expect((await router.request('/nonsense/drm-key')).status).toBe(404);
  expect(asked).toEqual([]);
});
