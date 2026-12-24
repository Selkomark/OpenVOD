import { expect, test } from 'vitest';
import type { VideoData } from '../api';
import { newestFirst, searchVideos, toContinue } from './search';
import { describeStep, hasFailed, isBusy } from './status';

const video = (over: Partial<VideoData>) => ({ id: 'a', title: '', description: '', filename: '', filmed_at: '2026-06-06', created_at: '2026-06-07T00:00:00Z', status: 'PUBLISHED', metadata: {}, ...over }) as VideoData;
const lake = video({ id: 'lake', title: 'First swim', description: 'The water was cold' });
const cafe = video({ id: 'cafe', title: 'Café', filename: 'IMG_1.MOV', filmed_at: '2026-12-13' });

test('finds words anywhere, in any order, without accents', () => {
  const find = (q: string) => searchVideos([lake, cafe], q, id => (id === 'lake' ? ['Summer 2026'] : [])).map(v => v.id);
  expect(find('')).toEqual(['lake', 'cafe']);
  expect(find('cold SWIM')).toEqual(['lake']);
  expect(find('summer')).toEqual(['lake']);
  expect(find('cafe')).toEqual(['cafe']);
  expect(find('december')).toEqual(['cafe']);
  expect(find('img_1')).toEqual(['cafe']);
  expect(find('swim december')).toEqual([]);
});

test('sorts by the filming date, then by the upload', () => {
  const later = video({ id: 'later', created_at: '2026-06-08T00:00:00Z' });
  expect([lake, cafe, later].sort(newestFirst).map(v => v.id)).toEqual(['cafe', 'later', 'lake']);
});

test('tells the step, how far it is and the reason of a failure', () => {
  const busy = video({ status: 'TRANSCODING', progress: { step: 'TRANSCODING', percent: 50, seconds_left: 350, copies: { done: 1, total: 4 } } });
  expect(describeStep(busy)).toEqual({ text: 'Making the copies, 1 of 4 ready', percent: 48, left: 'about 6 min left' });
  expect([isBusy(busy), hasFailed(busy)]).toEqual([true, false]);
  const failed = video({ status: 'ERROR', progress: { step: 'PACKAGING', failure: 'No space.' } });
  expect(describeStep(failed).text).toBe('No space.');
  expect([isBusy(failed), hasFailed(failed)]).toEqual([false, true]);
  expect(hasFailed(video({ status: 'UPLOADED', progress: { step: 'UPLOADED', stalled: true } }))).toBe(true);
});

test('goes on with what was watched last, and not with what is finished or not ready', () => {
  const at = (id: string, position: number, updated_at: string, status = 'PUBLISHED') => video({ id, status: status as any, watch: { position, updated_at, device: 'Mac', watched: false } });
  expect(toContinue([at('old', 50, '2026-01-01'), at('done', 0, '2026-01-04'), at('new', 9, '2026-01-02'), at('gone', 9, '2026-01-03', 'ERROR')]).map(v => v.id)).toEqual(['new', 'old']);
});
