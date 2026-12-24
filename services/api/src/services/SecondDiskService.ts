import type { SecondDiskAdapter } from '../adapters/SecondDiskAdapter';
import type { StorageAdapter } from '../adapters/StorageAdapter';
import type { SettingsRepository } from '../repositories/SettingsRepository';
import type { Video, VideoRepository } from '../repositories/VideoRepository';
import { RequestError } from './errors';
import { fileExtension } from './fileExtension';

const NAME = 'second_disk';
/** Stays free on the second disk */
const SPARE = 500 * 1024 ** 2;

/**
 * off: no folder is set. new: the folder is there and was never used. missing: the disk is not connected, or it
 * is another one.
 */
export type SecondDiskState = 'off' | 'new' | 'ready' | 'missing';

/** Copies originals to a folder on another disk. It never deletes anything there. */
export class SecondDiskService {
  private running: Promise<void> | null = null;
  private again = false;
  private now: { id: string; percent: number } | null = null;
  private error: string | null = null;

  constructor(
    /** Undefined when no folder is set */
    private readonly disk: SecondDiskAdapter | undefined,
    private readonly videos: VideoRepository,
    private readonly storage: StorageAdapter,
    private readonly settings: Pick<SettingsRepository, 'get' | 'set'>,
  ) {}

  async show() {
    const state = await this.state();
    const videos = await this.withOriginal();
    const copied = videos.filter(v => v.copied_at);
    return {
      state,
      disk: state === 'ready' || state === 'new' ? await this.disk!.disk() : null,
      copied: copied.length,
      waiting: videos.length - copied.length,
      last_copied_at: copied.map(v => v.copied_at!).sort((a, b) => a.getTime() - b.getTime()).pop() ?? null,
      copying: this.now,
      error: this.error,
    };
  }

  /** The visitor says that the folder is on the right disk. From then on it is known by its marker. */
  async use() {
    if (!this.disk) throw new RequestError(409, 'No folder is set for the second disk');
    const name = await this.disk.marker() ?? crypto.randomUUID();
    try {
      await this.disk.mark(name);
    } catch (err) {
      console.error('Could not use the second disk:', err);
      throw new RequestError(409, 'OpenVOD can not write to this folder. Is the disk connected?');
    }
    await this.settings.set(NAME, name);
    this.copySoon();
    return this.show();
  }

  /** Copies what is not there yet. Asked while it is copying, it looks once more afterwards. */
  copySoon(): Promise<void> {
    this.again = true;
    this.running ??= this.copyAll().finally(() => { this.running = null; this.now = null; });
    return this.running;
  }

  private async copyAll() {
    this.error = null;
    while (this.again) {
      this.again = false;
      if (await this.state() !== 'ready') return;
      for (const video of await this.withOriginal()) {
        try {
          if (!(await this.copyOne(video))) return;
        } catch (err) {
          console.error(`Could not copy the original of ${video.id}:`, err);
          this.now = null;
          this.error = 'A file could not be copied. OpenVOD tries again within an hour.';
        }
      }
    }
  }

  /** False when there is no use in going on with the next one */
  private async copyOne(video: Video): Promise<boolean> {
    const from = await this.storage.originalFile(video.id);
    if (!from) return true;
    const size = Bun.file(from).size;
    const name = copyName(video);
    // Known by its size, as reading every copy again each hour would wear out the disk
    if (await this.disk!.size(name) === size) {
      if (!video.copied_at) await this.videos.setCopied(video.id, name);
      return true;
    }
    if (video.copied_at) await this.videos.setCopied(video.id, null);

    // Asked before each file: the disk can be pulled out at any time
    if (await this.state() !== 'ready') return false;
    const free = (await this.disk!.disk())?.free;
    if (free !== undefined && free < size + SPARE) {
      this.error = 'The second disk is full.';
      return false;
    }
    this.now = { id: video.id, percent: 0 };
    await this.disk!.copy(from, name, bytes => { this.now = { id: video.id, percent: Math.floor((bytes / size) * 100) }; });
    await this.videos.setCopied(video.id, name);
    this.now = null;
    return true;
  }

  private async state(): Promise<SecondDiskState> {
    if (!this.disk) return 'off';
    const [known, marker] = [await this.settings.get(NAME), await this.disk.marker()];
    if (known) return marker === known ? 'ready' : 'missing';
    return await this.disk.disk() ? 'new' : 'missing';
  }

  private withOriginal = async () => (await this.videos.getAllVideos()).filter(v => !v.original_deleted_at);
}

/** The name that the file had, so that it can be found without OpenVOD, and enough of the id to tell two apart */
export function copyName({ id, filename }: Pick<Video, 'id' | 'filename'>) {
  const stem = filename.replace(/\.[^.]*$/, '').replace(/[/\\:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  // Disks allow 255 bytes, and a letter can take four
  return `${[...stem].slice(0, 50).join('') || 'video'} (${id}).${fileExtension(filename)}`;
}
