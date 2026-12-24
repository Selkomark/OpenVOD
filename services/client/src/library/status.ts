import type { VideoData, VideoStatus } from '../api';
import { formatTimeLeft } from '../format';

export const isReady = (video: VideoData) => video.status === 'PUBLISHED';
export const hasFailed = (video: VideoData) => video.status === 'ERROR' || !!video.progress?.stalled;
export const isBusy = (video: VideoData) => !isReady(video) && !hasFailed(video);

// Where each step starts on a bar for the whole way. Making the copies takes most of the time.
const STARTS: Partial<Record<VideoStatus, number>> = { UPLOADED: 0, ANALYZING: 2, TRANSCODING: 5, TRANSCODED: 90, PACKAGING: 91, PACKAGED: 95, THUMBNAILING: 96, READY_TO_PUBLISH: 99 };

/** What happens with a video that is not ready, in words and as a part of the whole way */
export function describeStep(video: VideoData): { text: string; percent: number; left?: string } {
  const { step = video.status, failure, stalled, percent = 0, seconds_left, copies } = video.progress ?? {};
  const start = STARTS[step] ?? 0;
  const done = step === 'TRANSCODING' ? start + percent * 0.85 : start;
  if (failure) return { text: failure, percent: done };
  if (stalled) return { text: 'Nothing has happened for a while. The service for this step may not be running.', percent: done };
  const text = {
    UPLOADED: 'Waiting to start', ANALYZING: 'Reading the file', TRANSCODED: 'Preparing for streaming', PACKAGING: 'Preparing for streaming',
    PACKAGED: 'Making the preview pictures', THUMBNAILING: 'Making the preview pictures', READY_TO_PUBLISH: 'Almost ready', PUBLISHED: 'Ready to watch', ERROR: 'Stopped',
    TRANSCODING: copies ? `Making the copies, ${copies.done} of ${copies.total} ready` : 'Making the copies',
  }[step];
  return { text, percent: Math.round(done), left: step === 'TRANSCODING' && seconds_left !== undefined ? formatTimeLeft(seconds_left) : undefined };
}
