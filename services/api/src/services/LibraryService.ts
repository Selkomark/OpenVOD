import { randomBytes } from 'crypto';
import type { StorageAdapter } from '../adapters/StorageAdapter';
import type { Video, VideoRepository } from '../repositories/VideoRepository';
import type { WatchingRepository } from '../repositories/WatchingRepository';
import { splitConverted } from './convertedFiles';
import { RequestError } from './errors';
import { describeProgress, othersActiveAt } from './progress';
import { TranscodeProgress } from './transcodeProgress';
import { FRAMES, videoView, watchView } from './videoView';

const DAY = 24 * 60 * 60 * 1000;
export const TRASH_DAYS = 30;
/** Longer than any worker is busy with one video */
const WORKERS_DONE_AFTER = 2 * DAY;
const USAGE_FRESH_FOR = 15_000;

export interface VideoChange {
  title?: string;
  description?: string;
  filmed_at?: string;
  /** "01" to "20", or empty for the first picture */
  cover?: string | null;
}

/** Everything a visitor does with the videos in the library, except watching them */
export class LibraryService {
  private usage?: { at: number; answer: ReturnType<LibraryService['measure']> };

  constructor(
    private readonly videos: VideoRepository,
    private readonly storage: StorageAdapter,
    private readonly transcoding = new TranscodeProgress(),
    private readonly watching?: WatchingRepository,
  ) {}

  async list() {
    const videos = await this.videos.getAllVideos();
    const histories = await this.videos.getHistories(videos.filter(v => v.status !== 'PUBLISHED').map(v => v.id));
    const lastActive = await this.videos.getLastActive();
    const watched = new Map((await this.watching?.getAll() ?? []).map(w => [w.video_id, w]));
    return videos.map(video => ({ ...this.view(video, histories.filter(h => h.video_id === video.id), lastActive), watch: watchView(watched.get(video.id)) }));
  }

  /** One video, also when it is in the trash */
  async show(video: Video) {
    return { ...this.view(video, await this.videos.getHistory(video.id), await this.videos.getLastActive()), watch: watchView(await this.watching?.get(video.id)) };
  }

  /** With its progress if it is not ready yet */
  view(video: Video, history: Parameters<typeof describeProgress>[1], lastActive: Parameters<typeof othersActiveAt>[1] = []) {
    if (video.status === 'PUBLISHED') return videoView(video, describeProgress(video, history));
    const progress = describeProgress(video, history, Date.now(), othersActiveAt(video.id, lastActive));
    const { target_resolutions = [], completed_resolutions = [] } = (video.metadata ?? {}) as any;
    const sizes = video.status === 'TRANSCODING' ? this.transcoding.describe(video.id, target_resolutions, completed_resolutions) : {};
    return videoView(video, { ...progress, ...sizes });
  }

  async edit(id: string, change: VideoChange) {
    const video = await this.find(id);
    if (change.filmed_at !== undefined) checkDate(change.filmed_at);
    if (change.cover && !(Number(change.cover) >= 1 && Number(change.cover) <= FRAMES)) throw new RequestError(400, 'There is no such picture');
    await this.videos.edit(id, change);
    if (change.cover !== undefined && video.cover?.startsWith('own:')) await this.storage.removeCovers(id);
  }

  async setOwnCover(id: string, picture: Uint8Array) {
    await this.find(id);
    if (picture[0] !== 0xff || picture[1] !== 0xd8 || picture[2] !== 0xff) throw new RequestError(400, 'The picture has to be a JPEG');
    // A new name each time, so that browsers do not show the old picture
    const version = randomBytes(8).toString('hex');
    await this.storage.saveCover(id, version, picture);
    await this.videos.edit(id, { cover: `own:${version}` });
    await this.storage.removeCovers(id, version);
  }

  async moveToTrash(ids: string[]) {
    return this.videos.moveToTrash(ids, new Date());
  }

  async restore(ids: string[]) {
    return this.videos.restore(ids);
  }

  async trash() {
    return (await this.videos.getTrash()).map(video => ({
      ...videoView(video),
      purge_at: new Date(new Date(video.deleted_at!).getTime() + TRASH_DAYS * DAY),
    }));
  }

  /** Deletes videos in the trash for ever, with all their files. Others are left alone, also when asked for. */
  async purge(ids: string[]) {
    return this.removeFiles(await this.videos.purge({ ids }));
  }

  async emptyExpired(now = Date.now()) {
    return this.removeFiles(await this.videos.purge({ deletedBefore: new Date(now - TRASH_DAYS * DAY) }));
  }

  /** A worker that was busy with a video when it was deleted may have written files since. They go here. */
  async sweepPurged(now = Date.now()) {
    const purged = await this.videos.getPurged();
    for (const { id } of purged) await this.storage.removeVideo(id);
    await this.videos.forgetPurged(purged.filter(p => now - new Date(p.purged_at).getTime() > WORKERS_DONE_AFTER).map(p => p.id));
  }

  /**
   * Deletes originals, but only of videos that play without them. Of the others it returns the ids.
   * This can not be undone.
   */
  async deleteOriginals(ids: string[]) {
    const [deleted, refused]: string[][] = [[], []];
    for (const id of ids) {
      const video = await this.videos.getVideo(id);
      const plays = video?.status === 'PUBLISHED' && (await this.storage.hasPackage(id, video.metadata.package ?? ''))
        && (await this.storage.convertedSizes(id)).length > 0;
      if (!plays) { refused!.push(id); continue; }
      await this.storage.removeOriginal(id);
      await this.videos.markOriginalDeleted(id);
      deleted!.push(id);
    }
    this.usage = undefined;
    return { deleted, refused };
  }

  /** The file as it was uploaded */
  async original(id: string) {
    const video = await this.find(id);
    const file = await this.storage.originalFile(id);
    if (!file) throw new RequestError(404, 'The original file was deleted');
    return { path: file, name: video.filename };
  }

  /** The converted MP4 that every phone and computer plays, called like the video */
  async copy(id: string) {
    const video = await this.find(id);
    const { keep } = splitConverted(await this.storage.convertedSizes(id));
    if (video.status !== 'PUBLISHED' || !keep) throw new RequestError(404, 'There is no copy to download yet');
    return { path: this.storage.convertedFile(id, keep), name: `${video.title || video.filename}.mp4` };
  }

  /** Called once a video is packaged */
  async removeUnneededConverted(id: string) {
    const { remove } = splitConverted(await this.storage.convertedSizes(id));
    await this.storage.removeConverted(id, remove);
    return remove;
  }

  /** Leftovers of videos that play from a complete package, for the command that removes them */
  async unneededConverted() {
    const found: { id: string; keep: number; remove: number[]; bytes: number }[] = [];
    for (const { id, status, metadata } of [...await this.videos.getAllVideos(), ...await this.videos.getTrash()]) {
      const { keep, remove } = splitConverted(await this.storage.convertedSizes(id));
      if (status !== 'PUBLISHED' || !keep || !remove.length || !(await this.storage.hasPackage(id, metadata.package ?? ''))) continue;
      const bytes = await Promise.all(remove.map(size => this.storage.convertedBytes(id, size)));
      found.push({ id, keep, remove, bytes: bytes.reduce((a, b) => a + b, 0) });
    }
    return found;
  }

  /** What a file says about when it was filmed, or else the day of the upload */
  async setFilmedAt(id: string, filmedAt: string | null | undefined) {
    const video = await this.find(id);
    await this.videos.setFilmedAtIfEmpty(id, filmedAt && isDate(filmedAt) ? filmedAt : new Date(video.created_at).toISOString().slice(0, 10));
  }

  /** What uses the disk. Measured at most every 15 seconds, however many pages ask. */
  async storageUse(now = Date.now()) {
    if (!this.usage || now - this.usage.at > USAGE_FRESH_FOR) this.usage = { at: now, answer: this.measure() };
    return this.usage.answer;
  }

  private async measure() {
    const [usage, disk] = await Promise.all([this.storage.usage(), this.storage.disk()]);
    const total = { original: 0, streaming: 0, converted: 0, pictures: 0 };
    for (const video of usage.values()) for (const kind of Object.keys(total) as (keyof typeof total)[]) total[kind] += video[kind];
    return { disk, total, videos: Object.fromEntries(usage) };
  }

  private async removeFiles(ids: string[]) {
    for (const id of ids) await this.storage.removeVideo(id);
    this.usage = undefined;
    return ids;
  }

  private async find(id: string) {
    const video = await this.videos.getVideo(id);
    if (!video) throw new RequestError(404, 'This video does not exist');
    return video;
  }
}

function isDate(date: string) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
  // 2026-02-30 is read as another day
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date) && date >= '1888-01-01' && time <= Date.now() + DAY;
}

function checkDate(date: string) {
  if (!isDate(date)) throw new RequestError(400, 'This is not a possible filming date');
}
