import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const run = promisify(execFile);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Names of packages and of own covers */
const VERSION = /^[0-9a-f]{16}$/;

/** The folders that have one folder per video, named by its id */
const FOLDERS = ['transcoded', 'packaged', 'thumbnails', 'covers'] as const;

export interface VideoUsage {
  original: number;
  streaming: number;
  converted: number;
  pictures: number;
}

export class StorageAdapter {
  constructor(
    private readonly storageRoot: string
  ) {}

  /**
   * Initializes the storage adapter and creates the root directory if missing.
   */
  async ensureDirectory() {
    await fs.mkdir(this.storageRoot, { recursive: true });
  }

  /**
   * Writes the file buffer to the local disk, ensuring nested paths exist.
   */
  async saveFile(filename: string, data: ArrayBuffer | Buffer): Promise<string> {
    const filePath = path.join(this.storageRoot, filename);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, new Uint8Array(data));
    return filePath;
  }

  /** Removes every file of one video. Paths come from its id alone, never from the database or a visitor. */
  async removeVideo(id: string) {
    this.check(id);
    for (const folder of FOLDERS) await fs.rm(path.join(this.storageRoot, folder, id), { recursive: true, force: true });
    await this.removeOriginal(id);
  }

  async removeOriginal(id: string) {
    this.check(id);
    for (const file of await this.originals(id)) await fs.rm(file, { force: true });
  }

  async originalFile(id: string): Promise<string | null> {
    this.check(id);
    return (await this.originals(id))[0] ?? null;
  }

  /** The converted files that are there, as the shorter side of the picture, smallest first */
  async convertedSizes(id: string): Promise<number[]> {
    this.check(id);
    const files = await fs.readdir(path.join(this.storageRoot, 'transcoded', id)).catch(() => [] as string[]);
    return files.flatMap(f => /^(\d+)p\.mp4$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  }

  async convertedBytes(id: string, size: number) {
    return fs.stat(this.convertedFile(id, size)).then(s => s.size, () => 0);
  }

  /** Whether the package that a video plays from is really there */
  async hasPackage(id: string, version: string) {
    this.check(id);
    if (!VERSION.test(version)) return false;
    return fs.access(path.join(this.storageRoot, 'packaged', id, version, 'master.m3u8')).then(() => true, () => false);
  }

  convertedFile(id: string, size: number) {
    this.check(id);
    if (!Number.isInteger(size)) throw new Error('Invalid size');
    return path.join(this.storageRoot, 'transcoded', id, `${size}p.mp4`);
  }

  async removeConverted(id: string, sizes: number[]) {
    for (const size of sizes) await fs.rm(this.convertedFile(id, size), { force: true });
  }

  async saveCover(id: string, version: string, picture: Uint8Array) {
    this.check(id);
    if (!VERSION.test(version)) throw new Error('Invalid version');
    await this.saveFile(`covers/${id}/${version}.jpg`, Buffer.from(picture));
  }

  /** Removes the own pictures of a video, except the one in use */
  async removeCovers(id: string, except?: string) {
    this.check(id);
    const dir = path.join(this.storageRoot, 'covers', id);
    for (const file of await fs.readdir(dir).catch(() => [] as string[])) {
      if (file !== `${except}.jpg`) await fs.rm(path.join(dir, file), { force: true });
    }
  }

  /** Bytes per video. `du` counts in one go what would be thousands of questions about small files. */
  async usage(): Promise<Map<string, VideoUsage>> {
    const videos = new Map<string, VideoUsage>();
    const add = (id: string, kind: keyof VideoUsage, bytes: number) => {
      if (!UUID.test(id)) return;
      const usage = videos.get(id) ?? { original: 0, streaming: 0, converted: 0, pictures: 0 };
      usage[kind] += bytes;
      videos.set(id, usage);
    };

    const ingest = path.join(this.storageRoot, 'ingest');
    for (const file of await fs.readdir(ingest).catch(() => [] as string[])) {
      const size = await fs.stat(path.join(ingest, file)).then(s => s.size, () => 0);
      add(file.split('.')[0]!, 'original', size);
    }
    const kinds = { transcoded: 'converted', packaged: 'streaming', thumbnails: 'pictures', covers: 'pictures' } as const;
    await Promise.all(FOLDERS.map(async (folder) => {
      const dir = path.join(this.storageRoot, folder);
      // Files that disappear meanwhile make it fail, but it still answers for the others
      const { stdout } = await run('du', ['-k', '-d', '1', dir], { maxBuffer: 2 ** 26 }).catch(err => ({ stdout: String(err.stdout ?? '') }));
      for (const line of stdout.split('\n')) {
        const [size, name] = line.split('\t');
        if (name && path.dirname(name) === dir) add(path.basename(name), kinds[folder], Number(size) * 1024);
      }
    }));
    return videos;
  }

  /**
   * The disk that holds the storage folder. In Docker, also in Docker Desktop, `df` reports the host's own disk for a mounted
   * folder, while statfs of Node and Bun multiplies with the wrong block size.
   */
  async disk(): Promise<{ total: number; free: number } | null> {
    try {
      const { stdout } = await run('df', ['-kP', this.storageRoot]);
      const [, total, , free] = stdout.trim().split('\n').pop()!.split(/\s+/);
      return Number(total) > 0 && Number(free) >= 0 ? { total: Number(total) * 1024, free: Number(free) * 1024 } : null;
    } catch {
      return null;
    }
  }

  private async originals(id: string) {
    const dir = path.join(this.storageRoot, 'ingest');
    const files = await fs.readdir(dir).catch(() => [] as string[]);
    return files.filter(f => f.startsWith(`${id}.`)).map(f => path.join(dir, f));
  }

  private check(id: string) {
    if (!UUID.test(id)) throw new Error('Invalid video id');
  }
}
