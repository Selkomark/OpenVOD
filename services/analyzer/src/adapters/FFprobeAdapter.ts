import { execFile } from 'child_process';
import { promisify } from 'util';

const run = promisify(execFile);

export class FFprobeAdapter {
  /** The tags of the file, such as when it was made */
  async tags(diskPath: string): Promise<Record<string, string>> {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', diskPath]);
    return JSON.parse(stdout).format?.tags ?? {};
  }
}
