import { expect, test } from 'bun:test';
import { sizesFor } from './sizes';

test('makes no size larger than the video', () => {
  expect(sizesFor(1080)).toEqual([1080, 720, 480, 360, 240, 144]);
  expect(sizesFor(500)).toEqual([480, 360, 240, 144]);
});
