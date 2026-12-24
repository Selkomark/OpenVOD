import { count } from '../format';
import type { QueueState } from './uploadQueue';

/** One line about the uploads for the top of every page, or null when there is nothing to tell */
export function summarize({ uploads }: Pick<QueueState, 'uploads'>): { text: string; part?: number } | null {
  const failed = uploads.filter(u => u.phase === 'failed').length;
  const counted = uploads.filter(u => u.phase !== 'failed');
  const done = counted.filter(u => u.phase === 'done').length;
  const now = counted.find(u => u.phase === 'sending' || u.phase === 'waiting');
  if (now) {
    const part = counted.reduce((sum, u) => sum + u.sent, 0) / counted.reduce((sum, u) => sum + u.size, 0);
    if (now.phase === 'waiting') return { text: 'Upload waits for the network', part };
    return { text: counted.length > 1 ? `Uploading ${done + 1} of ${counted.length}` : `Uploading ${Math.floor(part * 100)}%`, part };
  }
  if (failed) return { text: failed === 1 ? 'Upload failed' : `${count(failed, 'upload')} failed` };
  if (counted.some(u => u.phase === 'needs-file')) return { text: 'Upload paused' };
  return null;
}
