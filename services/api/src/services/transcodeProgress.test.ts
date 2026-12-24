import { expect, test } from 'bun:test';
import { TranscodeProgress } from './transcodeProgress';

test('weighs sizes by their pixels, and estimates the time left once it has seen some progress', () => {
  const progress = new TranscodeProgress();
  expect(progress.describe('a', [], [])).toEqual({});
  expect(progress.describe('a', [1000, 500], [])).toEqual({ percent: 0, seconds_left: undefined, copies: { done: 0, total: 2 } });
  progress.report('a', 1000, 0.25);
  expect(progress.describe('a', [1000, 500], [500], 0)).toMatchObject({ percent: 40, seconds_left: undefined, copies: { done: 1, total: 2 } });
  progress.report('a', 1000, 0.5);
  expect(progress.describe('a', [1000, 500], [500], 20_000)).toMatchObject({ percent: 60, seconds_left: 40 });
  progress.forget('a');
  expect(progress.describe('a', [1000, 500], [500])).toMatchObject({ percent: 20, seconds_left: undefined });
});
