import fs from 'fs/promises';
import path from 'path';

const MOST = 3;

export class TooOften extends Error {}

/**
 * Counts how often a task was started without coming to an end, on the volume that outlives the worker. A task is only
 * confirmed at its end, so one that takes the worker down with it would otherwise come back for ever.
 */
export class Attempts {
  constructor(private readonly folder = path.dirname(process.env.TURN_FILE || '/app/turn/lock')) {}

  /** Fails when the task was started too often */
  async begin(task: string) {
    await fs.mkdir(this.folder, { recursive: true });
    const before = Number(await fs.readFile(this.file(task), 'utf8').catch(() => 0));
    if (before >= MOST) throw new TooOften();
    await fs.writeFile(this.file(task), String(before + 1));
  }

  async end(task: string) {
    await fs.rm(this.file(task), { force: true });
  }

  private file = (task: string) => path.join(this.folder, `attempts-${encodeURIComponent(task)}`);
}
