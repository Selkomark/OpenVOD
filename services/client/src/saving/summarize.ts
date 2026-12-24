import { totalOf, type DownloadState, type Save } from './downloadQueue';

export const partOf = (save: Save) => save.loaded / (totalOf(save) || Infinity);

/** One line about what is on its way to Photos, for every page, or null when there is nothing to tell */
export function summarizeDownloads({ saves, elsewhere }: DownloadState): { text: string; part?: number } | null {
  if (elsewhere || !saves.length) return null;
  const has = (phase: Save['phase']) => saves.find(s => s.phase === phase);
  if (has('signed-out')) return { text: 'Sign in again to go on saving' };
  if (has('ready')) return { text: 'Ready to save to Photos', part: 1 };
  const now = has('loading') ?? has('waiting') ?? has('next');
  if (!now) return { text: 'Saving failed' };
  const part = partOf(now);
  return { text: now.phase === 'waiting' ? 'Saving waits for the network' : `Saving ${Math.floor(part * 100)}%`, part };
}
