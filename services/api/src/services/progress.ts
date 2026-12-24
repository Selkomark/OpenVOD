import type { VideoStatus } from '../db/types';

export interface HistoryEntry {
  status: VideoStatus;
  timestamp: Date | string;
  details: string | null;
}

export interface Progress {
  /** The last status the video reached, also after a failure */
  step: VideoStatus;
  /** Why the step after `step` failed, in words for the visitor */
  failure?: string;
  /** Nothing has happened for longer than usual. That is no failure: the video may still finish. */
  stalled?: boolean;
}

/** Marks history entries that the automatic recovery wrote, which are no progress */
export const AUTO_RECOVERED = 'Auto-recovered';

const DONE: VideoStatus[] = ['READY_TO_PUBLISH', 'PUBLISHED'];
const MINUTE = 60 * 1000;
const USUAL_TIME = 2 * MINUTE;

/** `history` is oldest first */
export function describeProgress(
  video: { status: VideoStatus; created_at: Date | string; updated_at: Date | string },
  history: HistoryEntry[],
  now = Date.now(),
): Progress {
  const last = history[history.length - 1];
  if (video.status === 'ERROR') {
    const reached = history.filter(h => h.status !== 'ERROR').pop();
    return { step: reached?.status ?? 'UPLOADED', failure: last?.details || 'Something went wrong in this step.' };
  }
  if (DONE.includes(video.status)) return { step: video.status };

  const moved = history.filter(h => !h.details?.startsWith(AUTO_RECOVERED)).pop();
  const moves = [new Date(moved?.timestamp ?? video.created_at).getTime()];
  // These can take long, but their workers report
  if (video.status === 'TRANSCODING' || video.status === 'PACKAGING') moves.push(new Date(video.updated_at).getTime());
  return { step: video.status, stalled: now - Math.max(...moves) > USUAL_TIME };
}

/** Where to go on after a step stopped: the queue event to send again and the status to go back to */
export function resumeFrom(step: VideoStatus): { event: string; status: VideoStatus } {
  if (step === 'TRANSCODED' || step === 'PACKAGING') return { event: 'package_task', status: 'TRANSCODED' };
  if (step === 'PACKAGED' || step === 'THUMBNAILING') return { event: 'thumbnail_task', status: 'PACKAGED' };
  return { event: 'video_uploaded', status: 'UPLOADED' };
}
