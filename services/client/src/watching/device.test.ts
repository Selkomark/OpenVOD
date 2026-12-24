import { expect, test } from 'vitest';
import { deviceName } from './device';

test('names the kind of device', () => {
  const name = (userAgent: string, maxTouchPoints = 0) => deviceName({ userAgent, maxTouchPoints });
  expect(name('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('iPhone');
  expect(name('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('iPad');
  expect(name('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('Mac');
  expect(name('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile', 5)).toBe('Android phone');
  expect(name('Mozilla/5.0 (Windows NT 10.0)')).toBe('Windows PC');
});
