/**
 * Reads the filming date of videos that were uploaded before OpenVOD kept one:
 *   docker compose exec analyzer bun src/backfillDates.ts
 * Can run again at any time: a date that is already there stays.
 */
import { readdir } from 'fs/promises';
import path from 'path';
import { FFprobeAdapter } from './adapters/FFprobeAdapter';
import { filmedAt } from './services/filmedAt';

const API_URL = process.env.API_URL || 'http://api:3000/api/videos';
const ingest = path.join(process.env.STORAGE_ROOT_PATH || '/app/storage', 'ingest');
const ffprobe = new FFprobeAdapter();

const files = await readdir(ingest);
const videos: { id: string }[] = await (await fetch(API_URL)).json();
for (const { id } of videos) {
  const file = files.find(f => f.startsWith(`${id}.`));
  const date = file ? await ffprobe.tags(path.join(ingest, file)).then(filmedAt, () => null) : null;
  const res = await fetch(`${API_URL}/${id}/filmed-at`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filmed_at: date }) });
  console.log(`${id}: ${date ?? 'no date in the file, so the day of the upload'}${res.ok ? '' : ` (failed: ${res.status})`}`);
}
