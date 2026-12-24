import type { VideoRepository } from '../repositories/VideoRepository';
import type { WatchingRepository } from '../repositories/WatchingRepository';
import { RequestError } from './errors';
import { watchView } from './videoView';

/**
 * What a position means. Close to the end the video counts as watched, as few people sit through the last
 * seconds, and right after the start there is nothing to go on with.
 */
export function judgePosition(position: number, duration?: number): { position: number; finished: boolean } {
  const margin = (seconds: number) => (duration ? Math.min(seconds, duration * 0.05) : seconds);
  if (duration && duration - position <= margin(30)) return { position: 0, finished: true };
  return { position: position < margin(10) ? 0 : position, finished: false };
}

/** Where the visitor is in a video, so that another device goes on there, and the moments they marked */
export class WatchingService {
  constructor(
    private readonly videos: VideoRepository,
    private readonly watching: WatchingRepository,
  ) {}

  async setPosition(id: string, position: number, device: string) {
    const video = await this.find(id);
    const { finished, ...place } = judgePosition(position, Number((video.metadata as any)?.duration) || undefined);
    // Watching it again does not make it unwatched
    return watchView(await this.watching.save(id, { ...place, device, ...(finished && { watched_at: new Date() }) }));
  }

  async setWatched(id: string, watched: boolean) {
    await this.find(id);
    return watchView(await this.watching.save(id, { position: 0, watched_at: watched ? new Date() : null }));
  }

  async moments(id: string) {
    await this.find(id);
    return this.watching.getMoments(id);
  }

  async addMoment(id: string, at: number, name: string) {
    await this.find(id);
    return this.watching.addMoment(id, at, name);
  }

  async removeMoment(id: string) {
    if (!await this.watching.removeMoment(id)) throw new RequestError(404, 'This moment does not exist any more');
  }

  private async find(id: string) {
    const video = await this.videos.getVideo(id);
    if (!video) throw new RequestError(404, 'This video does not exist');
    return video;
  }
}
