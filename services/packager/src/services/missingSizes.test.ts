import { expect, test } from 'bun:test';
import { missingSizes } from './missingSizes';

test('finds the sizes that were removed after an earlier package', () => {
  expect(missingSizes([1080, 720, 480], ['1080p.mp4'])).toEqual([720, 480]);
  expect(missingSizes([720, 480], ['480p.mp4', '720p.mp4', 'notes.txt'])).toEqual([]);
});
