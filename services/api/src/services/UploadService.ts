import fs from 'fs/promises';
import path from 'path';
import type { VideoRepository } from '../repositories/VideoRepository';
import type { PubSubAdapter } from '../adapters/PubSubAdapter';
import { fileExtension } from './fileExtension';

interface Upload {
  filename: string;
  size: number;
  /** Set once the video exists */
  videoId?: string;
  /** The pipeline was started: finishing again changes nothing */
  finished?: boolean;
}

export class UploadError extends Error {
  constructor(readonly status: 400 | 404 | 409 | 413, message: string, readonly offset?: number) {
    super(message);
  }
}

export const MAX_SIZE = 2 * 1024 ** 3;
export const MAX_PIECE = 16 * 1024 ** 2;
const ABANDONED_AFTER = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Uploads that arrive in pieces, one after the other. The size of the partial file says how much is there,
 * so an upload goes on from that byte after a refresh, a lost connection or a restart of this service.
 */
export class UploadService {
  private readonly dir: string;
  private readonly busy = new Set<string>();

  constructor(
    private readonly videoRepo: Pick<VideoRepository, 'createVideo' | 'updateGcsPath'>,
    private readonly pubSubAdapter: Pick<PubSubAdapter, 'publishEvent'>,
    private readonly storageRoot: string,
  ) {
    this.dir = path.join(storageRoot, 'uploads');
  }

  async create(filename: unknown, size: unknown, type: unknown) {
    if (typeof filename !== 'string' || !filename || filename.length > 255) throw new UploadError(400, 'Invalid file name');
    if (typeof type !== 'string' || !type.startsWith('video/')) throw new UploadError(400, 'Invalid file type');
    if (!Number.isSafeInteger(size) || (size as number) < 1) throw new UploadError(400, 'Invalid size');
    if ((size as number) > MAX_SIZE) throw new UploadError(413, 'The file is larger than 2 GB');

    const id = crypto.randomUUID();
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(this.part(id), '');
    await this.save(id, { filename, size: size as number });
    return { id, offset: 0 };
  }

  async status(id: string) {
    const upload = await this.load(id);
    return { offset: await this.offset(id, upload), size: upload.size };
  }

  async append(id: string, offset: number, piece: Uint8Array) {
    return this.alone(id, async () => {
      const upload = await this.load(id);
      const at = await this.offset(id, upload);
      if (offset !== at) throw new UploadError(409, 'The upload continues at another position', at);
      if (!piece.length || piece.length > MAX_PIECE || at + piece.length > upload.size) throw new UploadError(400, 'Invalid piece', at);
      await fs.appendFile(this.part(id), piece);
      return { offset: at + piece.length };
    });
  }

  /** Turns the complete file into a video and starts the pipeline, once, however often it is called */
  async finish(id: string) {
    return this.alone(id, async () => {
      const upload = await this.load(id);
      if (!upload.finished) {
        const at = await this.offset(id, upload);
        if (at !== upload.size) throw new UploadError(409, 'The upload is not complete', at);

        if (!upload.videoId) {
          const video = await this.videoRepo.createVideo({
            filename: upload.filename, gcs_path: '', size_bytes: String(upload.size), metadata: {}, resolution: undefined,
          });
          upload.videoId = video.id;
          await this.save(id, upload);
        }
        const diskPath = path.join(this.storageRoot, 'ingest', `${upload.videoId}.${fileExtension(upload.filename)}`);
        await fs.mkdir(path.dirname(diskPath), { recursive: true });
        // Already moved when an earlier call stopped after this point
        if (await exists(this.part(id))) await fs.rename(this.part(id), diskPath);
        await this.videoRepo.updateGcsPath(upload.videoId, `file://${diskPath}`);
        await this.pubSubAdapter.publishEvent('video_uploaded', { videoId: upload.videoId, diskPath });
        upload.finished = true;
        await this.save(id, upload);
      }
      return { id: upload.videoId!, filename: upload.filename, status: 'UPLOADED' };
    });
  }

  async cancel(id: string) {
    return this.alone(id, async () => {
      if ((await this.load(id)).videoId) throw new UploadError(409, 'The upload is already complete');
      await this.remove(id);
    });
  }

  /** Removes uploads that nobody continued for a day. Videos are elsewhere and stay. */
  async removeAbandoned(now = Date.now()) {
    for (const file of await fs.readdir(this.dir).catch(() => [])) {
      const id = path.basename(file, '.json');
      if (!file.endsWith('.json') || !UUID.test(id) || this.busy.has(id)) continue;
      const times = await Promise.all([this.info(id), this.part(id)].map(f => fs.stat(f).then(s => s.mtimeMs, () => 0)));
      if (now - Math.max(...times) > ABANDONED_AFTER) await this.remove(id);
    }
  }

  private part = (id: string) => path.join(this.dir, `${id}.part`);
  private info = (id: string) => path.join(this.dir, `${id}.json`);

  private async remove(id: string) {
    await fs.rm(this.part(id), { force: true });
    await fs.rm(this.info(id), { force: true });
  }

  private async load(id: string): Promise<Upload> {
    const text = UUID.test(id) && (await fs.readFile(this.info(id), 'utf8').catch(() => null));
    if (!text) throw new UploadError(404, 'This upload does not exist any more');
    return JSON.parse(text);
  }

  private async save(id: string, upload: Upload) {
    // Replaced in one go, so a crash leaves the old or the new version
    await fs.writeFile(`${this.info(id)}.tmp`, JSON.stringify(upload));
    await fs.rename(`${this.info(id)}.tmp`, this.info(id));
  }

  private async offset(id: string, upload: Upload) {
    // Once the video exists, the file was complete and may have moved
    return upload.videoId ? upload.size : (await fs.stat(this.part(id))).size;
  }

  private async alone<T>(id: string, work: () => Promise<T>): Promise<T> {
    if (this.busy.has(id)) throw new UploadError(409, 'This upload is busy');
    this.busy.add(id);
    try {
      return await work();
    } finally {
      this.busy.delete(id);
    }
  }
}

const exists = (file: string) => fs.access(file).then(() => true, () => false);
