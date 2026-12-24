import { expect, test } from 'bun:test';
import { partDone } from './progressLine';

test('reads the last time that ffmpeg reports', () => {
  expect(partDone('frame=1\nout_time_us=1000000\nprogress=continue\nframe=2\nout_time_us=2500000\nprogress=continue\n', 10)).toBe(0.25);
});

test('says nothing without a time or a duration, and never more than everything', () => {
  expect(partDone('out_time_us=N/A\n', 10)).toBeNull();
  expect(partDone('out_time_us=5\n', 0)).toBeNull();
  expect(partDone('out_time_us=11000000\n', 10)).toBe(1);
});
