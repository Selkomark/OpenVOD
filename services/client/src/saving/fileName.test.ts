import { expect, test } from 'vitest';
import { fileName } from './fileName';

test('names that a phone accepts', () => {
  expect(fileName('Sea / sun: "1"', [])).toBe('Sea   sun   1.mp4');
  expect(fileName('Sea', ['Sea.mp4'])).toBe('Sea 2.mp4');
  expect(fileName('??', [])).toBe('video.mp4');
});
