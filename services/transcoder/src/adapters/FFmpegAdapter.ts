import { exec } from 'child_process';
import { promisify } from 'util';
import { partDone } from '../services/progressLine';
import { runInTurn, threads } from '../../../worker-kit/src/turn';

const execAsync = promisify(exec);

export class FFmpegAdapter {
  async getVideoHeight(videoPath: string): Promise<number> {
    try {
      // Pull both width and height to accurately resolve vertical/horizontal container sizes
      const { stdout } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "${videoPath}"`);
      const raw = stdout.trim();
      const dims = raw.split('x');
      const width = parseInt(dims[0], 10);
      const height = parseInt(dims[1], 10);
      
      // Standard resolution scale "p" aligns with the shortest dimension natively
      if (!isNaN(width) && !isNaN(height)) {
         const result = Math.min(width, height);
         console.log(`[ffprobe] ${videoPath} -> raw="${raw}" width=${width} height=${height} -> resolved=${result}`);
         return result;
      }
      console.log(`[ffprobe] ${videoPath} -> raw="${raw}" PARSE FAILED, defaulting to 1080`);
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

  async transcodeVideo(diskPath: string, outputPath: string, resolution: number, onProgress: (done: number) => void = () => {}): Promise<void> {
    const duration = await this.getVideoDuration(diskPath);
    // The resolution is the shorter side. ffmpeg decides which one that is, after it has turned a phone's video upright.
    const vfScale = `scale=w='if(gte(iw,ih),-2,${resolution})':h='if(gte(iw,ih),${resolution},-2)'`;

    return runInTurn('ffmpeg', [
      '-v', 'error',
      '-progress', 'pipe:1',
      '-y',
      '-threads', threads(),
      '-i', diskPath,
      // The first audio track only: iPhones add a spatial one that ffmpeg would pick but cannot decode
      '-map', '0:v:0',
      '-map', '0:a:0?',
      '-vf', vfScale,
      '-filter_threads', threads(),
      '-c:v', 'libx264',
      '-threads', threads(),
      // Browsers do not play the 10-bit video of HDR recordings
      '-pix_fmt', 'yuv420p',
      '-preset', 'veryfast',
      // A key frame every 6 seconds, at the same place in all sizes: there the packager cuts and players switch
      '-force_key_frames', 'expr:gte(t,n_forced*6)',
      '-sc_threshold', '0',
      '-c:a', 'aac',
      // Browsers refuse the 5.1 sound of many films once it is AAC, and with it the whole video
      '-ac', '2',
      // Its index first, so that a saved copy opens at once
      '-movflags', '+faststart',
      outputPath
    ], {
      onOutput: text => {
        const done = partDone(text, duration);
        if (done !== null) onProgress(done);
      },
    });
  }
}
