import { expect, test } from 'bun:test';
import { sizesFor } from './sizes';

test('makes no size larger than the video', () => {
  expect(sizesFor(1080)).toEqual([1080, 720, 480, 360, 240, 144]);
  expect(sizesFor(500)).toEqual([480, 360, 240, 144]);
});

test('makes no size larger than the visitor wants to keep', () => {
  expect(sizesFor(2160, 720)).toEqual([720, 480, 360, 240, 144]);
  expect(sizesFor(480, 1080)).toEqual([480, 360, 240, 144]);
  expect(sizesFor(1080, null)[0]).toBe(1080);
});
