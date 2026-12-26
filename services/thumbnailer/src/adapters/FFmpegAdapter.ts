import { exec } from 'child_process';
import { promisify } from 'util';
import { runInTurn, threads } from '../../../worker-kit/src/turn';

const execAsync = promisify(exec);

export class FFmpegAdapter {
  async getVideoHeight(videoPath: string): Promise<number> {
    try {
      // Pull both width and height to accurately resolve vertical/horizontal container sizes
      const { stdout } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "${videoPath}"`);
      const dims = stdout.trim().split('x');
      const width = parseInt(dims[0], 10);
      const height = parseInt(dims[1], 10);
      
      // Standard resolution scale "p" aligns with the shortest dimension natively
      if (!isNaN(width) && !isNaN(height)) {
         return Math.min(width, height);
      }
      return 1080;
    } catch (err) {
      console.error('ffprobe metadata failed:', err);
      return 1080;
    }
  }

  async getVideoDuration(videoPath: string): Promise<number> {
    try {
      const { stdout } = await execAsync(`ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`);
      return parseFloat(stdout.trim()) || 0;
    } catch (err) {
      console.error('ffprobe duration failed:', err);
      return 0;
    }
  }

  async extractThumbnailSequence(diskPath: string, outputDir: string, resolution: number, durationSecs: number, frameCount: number): Promise<void> {
    // The resolution is the shorter side. ffmpeg decides which one that is, after it has turned a phone's video upright.
    const scaleArgs = `scale=w='if(gte(iw,ih),-2,${resolution})':h='if(gte(iw,ih),${resolution},-2)'`;

    const fps = frameCount / durationSecs;

    return runInTurn('ffmpeg', [
      '-v', 'error',
      '-threads', threads(),
      '-i', diskPath,
      '-t', durationSecs.toString(),
      '-vf', `fps=${fps},${scaleArgs}`,
      '-filter_threads', threads(),
      '-vframes', frameCount.toString(),
      '-q:v', '2',
      '-y',
      `${outputDir}/%02d.jpeg`
    ]);
  }
}
