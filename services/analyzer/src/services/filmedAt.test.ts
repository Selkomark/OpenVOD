import { expect, test } from 'bun:test';
import { filmedAt } from './filmedAt';

const now = Date.parse('2026-06-10T12:00:00Z');

test('takes the local day of an iPhone before the one in UTC', () => {
  expect(filmedAt({ 'com.apple.quicktime.creationdate': '2026-06-07T00:30:00+0200', creation_time: '2026-06-06T22:30:00.000000Z' }, now)).toBe('2026-06-07');
});

test('takes the creation time of other files', () => {
  expect(filmedAt({ creation_time: '2025-01-02T03:04:05.000000Z' }, now)).toBe('2025-01-02');
});

test('does not believe a camera without a clock, the future or nonsense', () => {
  for (const creation_time of ['1904-01-01T00:00:00Z', '1970-01-01T00:00:00Z', '2031-01-01T00:00:00Z', 'yesterday', '', undefined]) {
    expect(filmedAt({ creation_time }, now)).toBeNull();
  }
});

test('goes on to the creation time when the first date is wrong', () => {
  expect(filmedAt({ 'com.apple.quicktime.creationdate': '1970-01-01T00:00:00+0000', creation_time: '2025-01-02T03:04:05Z' }, now)).toBe('2025-01-02');
});
