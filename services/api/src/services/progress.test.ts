import { expect, test } from 'bun:test';
import { describeProgress, resumeFrom } from './progress';

const now = Date.parse('2026-01-01T12:00:00Z');
const ago = (minutes: number) => new Date(now - minutes * 60_000);
const entry = (status: any, minutes: number, details: string | null = null) => ({ status, timestamp: ago(minutes), details });

test('a failure names the step that was reached and the reason', () => {
  const history = [entry('ANALYZING', 3), entry('TRANSCODING', 2), entry('ERROR', 1, 'The 720p version could not be made.')];
  expect(describeProgress({ status: 'ERROR', created_at: ago(4), updated_at: ago(0) }, history, now))
    .toEqual({ step: 'TRANSCODING', failure: 'The 720p version could not be made.' });
});

test('an upload that no worker picks up is stalled, not failed', () => {
  expect(describeProgress({ status: 'UPLOADED', created_at: ago(1), updated_at: ago(0) }, [], now)).toEqual({ step: 'UPLOADED', stalled: false });
  expect(describeProgress({ status: 'UPLOADED', created_at: ago(3), updated_at: ago(0) }, [], now)).toEqual({ step: 'UPLOADED', stalled: true });
});

test('the automatic recovery does not count as progress', () => {
  const history = [entry('UPLOADED', 1, 'Auto-recovered stalled transcode via Polling')];
  expect(describeProgress({ status: 'UPLOADED', created_at: ago(9), updated_at: ago(0) }, history, now).stalled).toBe(true);
});

test('a slow transcode is not stalled while its worker reports, but it is when the reports stop', () => {
  const started = [entry('TRANSCODING', 50)];
  const at = (minutes: number) => ({ status: 'TRANSCODING' as const, created_at: ago(51), updated_at: ago(minutes) });
  expect(describeProgress(at(0.5), started, now).stalled).toBe(false);
  expect(describeProgress(at(4), started, now).stalled).toBe(true);
});

test('goes on from the step that stopped', () => {
  expect(resumeFrom('TRANSCODING').event).toBe('video_uploaded');
  expect(resumeFrom('PACKAGING').event).toBe('package_task');
  expect(resumeFrom('THUMBNAILING').event).toBe('thumbnail_task');
});
