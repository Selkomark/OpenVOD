import { exec, spawn, type StdioOptions } from 'child_process';
import { promisify } from 'util';
import { partDone } from '../services/progressLine';

const execAsync = promisify(exec);

// ffmpeg's messages go to the container log. In a pipe that nobody reads they fill it up and ffmpeg stops for ever.
const FFMPEG_STDIO: { stdio: StdioOptions } = { stdio: ['ignore', 'ignore', 'inherit'] };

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

    return new Promise((resolve, reject) => {
      const ffmpeg = spawn('ffmpeg', [
        '-v', 'error',
        '-progress', 'pipe:1',
        '-y',
        '-i', diskPath,
        // The first audio track only: iPhones add a spatial one that ffmpeg would pick but cannot decode
        '-map', '0:v:0',
        '-map', '0:a:0?',
        '-vf', vfScale,
        '-c:v', 'libx264',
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
      ], { stdio: ['ignore', 'pipe', 'inherit'] });

      ffmpeg.stdout!.on('data', (data) => {
        const done = partDone(data.toString(), duration);
        if (done !== null) onProgress(done);
      });

      ffmpeg.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}`));
      });
    });
  }

  extractThumbnail(diskPath: string, outputPath: string, timestamp: number): Promise<void> {
    return new Promise((resolve, reject) => {
      // Calculate HH:MM:SS.mmm formatted timestamp
      const s = timestamp % 60;
      const m = Math.floor(timestamp / 60) % 60;
      const h = Math.floor(timestamp / 3600);
      const timeStr = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
      
      const ffmpeg = spawn('ffmpeg', [
        '-v', 'error',
        '-ss', timeStr,
        '-i', diskPath,
        '-vframes', '1',
        '-q:v', '2',
        '-y',
        outputPath
      ], FFMPEG_STDIO);

      ffmpeg.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}`));
      });
    });
  }
}
