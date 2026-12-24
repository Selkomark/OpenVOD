import { expect, test } from 'vitest';
import { count, formatDay, formatDuration, formatSize, formatSpeed, formatTimeLeft, formatRemaining } from './format';

test('durations', () => {
  expect([0, 42.9, 504, 3723, -1].map(formatDuration)).toEqual(['0:00', '0:42', '8:24', '1:02:03', '0:00']);
});
test('sizes', () => {
  expect([5, 1.5e6, 2.94e9, 1.42e10].map(formatSize)).toEqual(['1 KB', '2 MB', '2.9 GB', '14 GB']);
});
test('days do not change with the time zone', () => {
  expect(formatDay('2026-01-01')).toBe('Jan 1, 2026');
  expect(formatDay('2026-06-06', true)).toBe('June 6, 2026');
});
test('time left and counts', () => {
  expect([20, 350, 7200].map(formatTimeLeft)).toEqual(['less than a minute left', 'about 6 min left', 'about 2 hours left']);
  expect([count(1, 'video'), count(2, 'video')]).toEqual(['1 video', '2 videos']);
});

test('tells what is left of a video', () => {
  expect([20, 312, 3540, 7260].map(formatRemaining)).toEqual(['20 sec left', '5 min left', '59 min left', '2 h 1 min left']);
});

test('speed', () => {
  expect([8_420_000, 640_300, 12].map(formatSpeed)).toEqual(['8.4 MB/s', '640 KB/s', '1 KB/s']);
});
