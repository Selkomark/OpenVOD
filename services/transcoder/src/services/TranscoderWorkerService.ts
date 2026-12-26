import type { ApiClient } from '../adapters/ApiClient';
import type { PubSubClient } from '../adapters/PubSubClient';
import type { FFmpegAdapter } from '../adapters/FFmpegAdapter';
import { Attempts } from '../../../worker-kit/src/attempts';
import { failureText } from '../../../worker-kit/src/failure';
import { needRoom } from '../../../worker-kit/src/room';
import path from 'path';
import fs from 'fs/promises';

interface Task {
  id: string;
  data: { toString(): string };
  ack(): void;
  nack(): void;
}

export class TranscoderWorkerService {
  constructor(
    private apiClient: Pick<ApiClient, 'heartbeat' | 'getVideo' | 'postRenditionComplete' | 'updateStatus'>,
    private pubSubClient: Pick<PubSubClient, 'ensureTopicAndSub'>,
    private ffmpegAdapter: Pick<FFmpegAdapter, 'transcodeVideo'>,
    private storageRootPath: string,
    private attempts: Pick<Attempts, 'begin' | 'end'> = new Attempts(),
    private pause = 5_000,
  ) {}

  async start(): Promise<void> {
    console.log('Starting Worker loop, one size at a time...');
    const subscription = await this.pubSubClient.ensureTopicAndSub('transcode_task', 'transcoder_worker_sub');
    subscription.on('message', message => this.handle(message));
  }

  /** Confirms the task at its end: if this worker stops halfway, the queue hands it out again */
  async handle(message: Task): Promise<void> {
    const { videoId, resolution, diskPath } = JSON.parse(message.data.toString());

    let video;
    try {
      // First, as the video may have waited long, which the API must not take for a stop
      await this.apiClient.heartbeat(videoId, resolution, 0);
      video = await this.apiClient.getVideo(videoId);
    } catch (err) {
      console.error('The API does not answer, trying again soon:', err);
      await new Promise(r => setTimeout(r, this.pause));
      return message.nack();
    }
    // Deleted, or another size failed and the visitor decides, or a second task for the same size
    if (!video || video.status === 'ERROR' || video.metadata.completed_resolutions?.includes(resolution)) {
      console.log(`Not converting ${resolution}p of ${videoId}, it is not needed.`);
      return message.ack();
    }

    console.log(`Worker executing -> ${resolution}p for video ${videoId}`);
    let done = 0;
    const heartbeat = setInterval(() => this.apiClient.heartbeat(videoId, resolution, done), 5_000);
    try {
      await this.attempts.begin(message.id);
      const outputDir = path.join(this.storageRootPath, 'transcoded', videoId);
      await fs.mkdir(outputDir, { recursive: true });
      // No size is usually larger than the original, and the packager makes a copy of each
      await needRoom(outputDir, 2 * (await fs.stat(diskPath)).size);
      // Force output to .mp4 container for Shaka-packager compatibility
      const outputPath = path.join(outputDir, `${resolution}p.mp4`);

      await this.ffmpegAdapter.transcodeVideo(diskPath, outputPath, resolution, part => { done = part; });
      console.log(`Successfully transcoded ${resolution}p`);

      await this.apiClient.postRenditionComplete(videoId, resolution);
    } catch (err) {
      console.error(`Failed to transcode ${resolution}p`, err);
      await this.apiClient.updateStatus(videoId, 'ERROR', failureText(`The ${resolution}p version could not be made.`, err));
    } finally {
      clearInterval(heartbeat);
      await this.attempts.end(message.id);
      message.ack();
    }
  }
}
