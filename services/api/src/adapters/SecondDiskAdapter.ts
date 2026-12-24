import { execFile } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const run = promisify(execFile);
const MARKER = '.vod-second-disk';

/**
 * A folder on another disk. When that disk is not connected, the same path can lead to an empty folder on the
 * server's own disk. So the folder has a marker, and without it nothing is written.
 */
export class SecondDiskAdapter {
  constructor(private readonly root: string) {}

  /** The name in the marker, or null when there is no folder or no marker */
  async marker(): Promise<string | null> {
    return fs.readFile(path.join(this.root, MARKER), 'utf8').then(text => text.trim(), () => null);
  }

  async mark(name: string) {
    // The folder itself is never made: it is there when the disk is
    await fs.writeFile(path.join(this.root, MARKER), `${name}\n`);
  }

  async size(name: string): Promise<number | null> {
    return fs.stat(this.file(name)).then(s => s.size, () => null);
  }

  async disk(): Promise<{ total: number; free: number } | null> {
    try {
      const { stdout } = await run('df', ['-kP', this.root]);
      const [, total, , free] = stdout.trim().split('\n').pop()!.split(/\s+/);
      return Number(total) > 0 && Number(free) >= 0 ? { total: Number(total) * 1024, free: Number(free) * 1024 } : null;
    } catch {
      return null;
    }
  }

  /** Copies a file, reads the copy again and compares. Under its name there is only ever a complete copy. */
  async copy(from: string, name: string, onProgress: (bytes: number) => void) {
    const part = this.file(`${name}.part`);
    await fs.mkdir(path.dirname(part), { recursive: true });
    try {
      const original = createHash('sha256');
      const target = await fs.open(part, 'w');
      try {
        let done = 0;
        for await (const piece of Bun.file(from).stream()) {
          original.update(piece);
          // It may take less than it was given
          for (let at = 0; at < piece.length;) at += (await target.write(piece, at)).bytesWritten;
          onProgress(done += piece.length);
        }
        await target.sync();
      } finally {
        await target.close();
      }
      const copy = createHash('sha256');
      for await (const piece of Bun.file(part).stream()) copy.update(piece);
      if (original.digest('hex') !== copy.digest('hex')) throw new Error('The copy is not the same as the original');
      await fs.rename(part, this.file(name));
    } catch (err) {
      await fs.rm(part, { force: true }).catch(() => {});
      throw err;
    }
  }

  private file(name: string) {
    if (path.basename(name) !== name || name.startsWith('.')) throw new Error('Invalid name');
    return path.join(this.root, 'originals', name);
  }
}
