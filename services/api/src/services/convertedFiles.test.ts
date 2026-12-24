import { expect, test } from 'bun:test';
import { splitConverted } from './convertedFiles';

test('keeps the largest file up to 1080p', () => {
  expect(splitConverted([144, 720, 1080, 1440, 2160])).toEqual({ keep: 1080, remove: [144, 720, 1440, 2160] });
  expect(splitConverted([144, 480])).toEqual({ keep: 480, remove: [144] });
});

test('never removes the last file', () => {
  expect(splitConverted([1440, 2160])).toEqual({ keep: 1440, remove: [2160] });
  expect(splitConverted([720])).toEqual({ keep: 720, remove: [] });
  expect(splitConverted([])).toEqual({ keep: null, remove: [] });
});
