import { ApiClient } from '../adapters/ApiClient';
import { PubSubClient } from '../adapters/PubSubClient';
import { ShakaAdapter } from '../adapters/ShakaAdapter';
import path from 'path';
import fs from 'fs/promises';
import crypto from 'crypto';
import { missingSizes } from './missingSizes';
import { Attempts } from '../../../worker-kit/src/attempts';
import { failureText } from '../../../worker-kit/src/failure';
import { needRoom } from '../../../worker-kit/src/room';

export class PackagerWorkerService {
  constructor(
    private apiClient: ApiClient,
    private pubSubClient: PubSubClient,
    private shakaAdapter: ShakaAdapter,
    private storageRootPath: string,
    private attempts = new Attempts()
  ) {}

  async start(): Promise<void> {
    const subscription = await this.pubSubClient.ensureTopicAndSub('package_task', 'packager_worker_sub');
    console.log(`Starting Packager Worker loop on explicitly: ${subscription.name}...`);

    subscription.on('message', async (message) => {
      let videoId: string | null = null;
      let outputDir: string | null = null;
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      try {
        const payload = JSON.parse(message.data.toString());
        videoId = payload.videoId;
        console.log(`Executing Packaging task for video: ${videoId}`);

        // First, as the video may have waited long, which the API must not take for a stop
        await this.apiClient.heartbeat(videoId!);
        const inputDir = path.join(this.storageRootPath, 'transcoded', videoId!);
        const video = await this.apiClient.getVideo(videoId!);
        if (!video) {
          console.log(`Video ${videoId} was deleted, nothing to package.`);
          message.ack();
          return;
        }
        // Most converted files go once a video is packaged. Packaging what is left would lose its other sizes.
        const missing = missingSizes(video.metadata.target_resolutions ?? [], await fs.readdir(inputDir).catch(() => []));
        if (video.metadata.package && missing.length) {
          console.error(`Not packaging ${videoId} again: its ${missing.join('p, ')}p files are gone. Send video_uploaded to convert it first.`);
          message.ack();
          return;
        }

        await this.attempts.begin(message.id);
        await this.apiClient.updateStatus(videoId!, 'PACKAGING');
        heartbeat = setInterval(() => this.apiClient.heartbeat(videoId!), 30_000);

        // A new folder each time: caches keep the old files, which need the old key
        const version = crypto.randomBytes(8).toString('hex');

        const files = await fs.readdir(inputDir);
        const mp4Files = files.filter(f => f.endsWith('.mp4'));

        if (mp4Files.length === 0) {
          console.log(`No transcoded MP4 components detected internally for ${videoId}!`);
          await this.apiClient.updateStatus(videoId!, 'ERROR', 'There were no converted files to package.');
          message.ack();
          return;
        }

        const sizes = await Promise.all(mp4Files.map(async file => (await fs.stat(path.join(inputDir, file))).size));
        await needRoom(inputDir, sizes.reduce((sum, size) => sum + size, 0));

        // Generate unique DRM keys for this video
        const drmKeyId = crypto.randomBytes(16).toString('hex');
        const drmKey = crypto.randomBytes(16).toString('hex');
        console.log(`Generated DRM keys for ${videoId}: keyId=${drmKeyId}`);

        const packageDir = path.join(this.storageRootPath, 'packaged', videoId!, version);
        outputDir = packageDir;
        // Short files instead of one large one: players then ask for whole files, which a CDN can keep.
        // They end in .mp4 because CDNs go by the extension, and not all know .m4s.
        const output = async (name: string) => {
          await fs.mkdir(path.join(packageDir, name), { recursive: true });
          return `init_segment=${packageDir}/${name}/init.mp4,segment_template=${packageDir}/${name}/$Number$.mp4,playlist_name=${name}.m3u8,drm_label=key1`;
        };

        const args: string[] = [];
        for (const file of mp4Files) {
          const filePath = path.join(inputDir, file);
          const stem = path.basename(file, '.mp4');
          args.push(`in=${filePath},stream=video,${await output(stem)}`);
        }

        // Extract audio if the source file has an audio track
        const audioSource = mp4Files.find(f => f.startsWith('1080p')) || mp4Files[0];
        const audioPath = path.join(inputDir, audioSource);
        const hasAudio = await this.probeHasAudio(audioPath);
        if (hasAudio) {
          args.push(`in=${audioPath},stream=audio,${await output('audio')}`);
          console.log(`Audio track detected in ${audioSource}, including in package.`);
        } else {
          console.log(`No audio track in ${audioSource}, packaging video-only.`);
        }

        // Output paths 
        args.push('--hls_master_playlist_output', `${packageDir}/master.m3u8`);
        args.push('--mpd_output', `${packageDir}/manifest.mpd`);
        args.push('--segment_duration', '6');
        // Several files would otherwise mean a live stream
        args.push('--generate_static_live_mpd');

        // DRM Settings (per-video unique keys)
        args.push('--enable_raw_key_encryption');
        // Safari and iPhones only decrypt cbcs; Chrome plays it as well
        args.push('--protection_scheme', 'cbcs');
        // Where native HLS players fetch the key; without it they get no usable key
        args.push('--hls_key_uri', `/api/videos/${videoId}/drm-key`);
        args.push('--clear_lead', '0');
        args.push('--keys', `label=key1:key_id=${drmKeyId}:key=${drmKey}`);

        await this.shakaAdapter.runPackager(args);

        // Only now: until here the video plays from its previous folder with its previous key
        await this.apiClient.storePackage(videoId!, version, drmKeyId, drmKey);
        outputDir = null;

        console.log(`Successfully packaged dynamically: ${videoId}`);
        await this.apiClient.updateStatus(videoId!, 'PACKAGED');

      } catch (err: any) {
        console.error('Packaging failed!', err);
        if (outputDir) await fs.rm(outputDir, { recursive: true, force: true });
        if (videoId) {
          await this.apiClient.updateStatus(videoId, 'ERROR', failureText('The video could not be prepared for streaming.', err));
        }
      } finally {
        clearInterval(heartbeat);
        await this.attempts.end(message.id);
      }
      
      message.ack();
    });

    subscription.on('error', err => {
      console.error('PubSub stream disconnected internally! Error:', err);
    });
  }

  private async probeHasAudio(filePath: string): Promise<boolean> {
    const { exec } = await import('child_process');
    const { promisify } = await import('util');
    const execAsync = promisify(exec);
    try {
      const { stdout } = await execAsync(`ffprobe -v error -select_streams a -show_entries stream=codec_type -of csv=p=0 "${filePath}"`);
      return stdout.trim().length > 0;
    } catch {
      return false;
    }
  }
}
