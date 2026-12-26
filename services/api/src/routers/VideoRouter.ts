import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { VideoController } from '../controllers/VideoController';
import { UpdateStatusSchema } from '../controllers/VideoController';
import type { VideoRepository } from '../repositories/VideoRepository';
import { PubSubAdapter } from '../adapters/PubSubAdapter';
import type { VideoStatus } from '../db/types';
import type { LibraryService } from '../services/LibraryService';
import type { TranscodeProgress } from '../services/transcodeProgress';
import { prepare } from './answers';
import { AUTO_RECOVERED, describeProgress, othersActiveAt, resumeFrom } from '../services/progress';

const HEX = (length: number) => z.string().regex(new RegExp(`^[0-9a-f]{${length}}$`));
const PackageSchema = z.object({ version: HEX(16), keyId: HEX(32), key: HEX(32) });

// Part of a size that is converted, 0 to 1
const HeartbeatSchema = z.object({ resolution: z.number().int().positive(), done: z.number() });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createVideoRouter(videoController: VideoController, videoRepo: VideoRepository, pubSubAdapter: PubSubAdapter | undefined, library: LibraryService, transcoding: TranscodeProgress, onPublished = () => {}) {
  const router = prepare(new Hono());

  // Sends the queue event of a stopped step again. The status is set first: a quick worker must not be overwritten.
  const resume = async (video: any, step: VideoStatus, details: string): Promise<VideoStatus> => {
    const { event, status } = resumeFrom(step);
    await videoRepo.updateStatus(video.id, status, details);
    await pubSubAdapter?.publishEvent(event, {
      videoId: video.id,
      diskPath: video.gcs_path.replace('file://', ''),
      targetResolutions: video.metadata?.target_resolutions || [1080],
    });
    return status;
  };

  // 1. Direct Multipart Form Upload
  router.post('/upload', async (c) => {
    const body = await c.req.parseBody();
    const file = body['video'] as File | undefined;
    
    if (!file) {
      return c.json({ error: 'No video file provided' }, 400);
    }
    
    try {
      const result = await videoController.uploadFile(file);
      return c.json(result, 201);
    } catch (e: any) {
      return c.json({ error: e.message }, 500);
    }
  });

  // 2. Webhook/Callback for Rust Workers
  router.post('/:id/status', zValidator('json', UpdateStatusSchema), async (c) => {
    const id = c.req.param('id');
    const { status, details } = c.req.valid('json');
    if (!UUID.test(id) || !(await videoRepo.updateStatus(id, status, details))) return c.json({ error: 'Not found' }, 404);

    if (status === 'PACKAGED') {
        // It plays now, whatever happens to the leftovers
        await library.removeUnneededConverted(id).catch(err => console.error(`Could not remove converted files of ${id}:`, err));
    }
    if (status === 'PACKAGED' && pubSubAdapter) {
        const video = await videoRepo.getVideo(id);
        if (video) {
            const diskPath = video.gcs_path.replace('file://', '');
            const metadata: any = video.metadata || {};
            const targetResolutions = metadata.target_resolutions || [1080];
            await pubSubAdapter.publishEvent('thumbnail_task', { videoId: id, diskPath, targetResolutions });
        }
    }

    if (status === 'PUBLISHED') onPublished();

    return c.json({ success: true });
  });

  router.post('/:id/heartbeat', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
    await videoRepo.touch(id);
    const report = HeartbeatSchema.safeParse(await c.req.json().catch(() => null));
    if (report.success) transcoding.report(id, report.data.resolution, report.data.done);
    return c.json({ success: true });
  });

  // 3. Fetch specific video status
  router.get('/:id', async (c) => {
    const id = c.req.param('id');
    const video = UUID.test(id) ? await videoRepo.getVideo(id) : undefined;
    if (!video) return c.json({ error: 'Not found' }, 404);

    // Deadman switch / Timeout automatic recovery. A failed video waits for the visitor to try again, and others for their turn.
    const STALL_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
    try {
      const isWaiting = !video.deleted_at && !['ERROR', 'READY_TO_PUBLISH', 'PUBLISHED'].includes(video.status);
      const activeAt = isWaiting ? othersActiveAt(id, await videoRepo.getLastActive()) : 0;
      const timeSinceUpdate = Date.now() - Math.max(activeAt, new Date(video.updated_at as string | Date).getTime());
      if (isWaiting && timeSinceUpdate > STALL_TIMEOUT_MS) {
        console.log(`[Recovery] Video ${id} stalled in ${video.status}.`);
        video.status = await resume(video, video.status, `${AUTO_RECOVERED} after no progress in ${video.status}`);
      }
    } catch (e) {
      console.error("[Recovery] Validation block failed natively:", e);
    }

    return c.json(await library.show(video));
  });

  // 3b. Try again after a failed or stalled step
  router.post('/:id/retry', async (c) => {
    const id = c.req.param('id');
    const video = UUID.test(id) ? await videoRepo.getVideo(id) : undefined;
    if (!video) return c.json({ error: 'Not found' }, 404);

    const { step, failure, stalled } = describeProgress(video, await videoRepo.getHistory(id), Date.now(), othersActiveAt(id, await videoRepo.getLastActive()));
    if (!failure && !stalled) return c.json({ error: 'This video is not waiting for another try' }, 409);

    await resume(video, step, 'Another try');
    return c.json({ success: true });
  });

  // 4. Register Rendition Targets
  router.post('/:id/rendition-targets', async (c) => {
    const id = c.req.param('id');
    const { targets } = await c.req.json();
    await videoRepo.setRenditionTargets(id, targets);
    return c.json({ success: true });
  });

  // 5. Mark Rendition Complete
  router.post('/:id/rendition-complete', async (c) => {
    const id = c.req.param('id');
    const { resolution } = await c.req.json();
    
    const isFullyComplete = await videoRepo.markRenditionComplete(id, resolution);
    if (isFullyComplete) {
        transcoding.forget(id);
        await videoRepo.updateStatus(id, 'TRANSCODED', 'All renditions generated');
        if (pubSubAdapter) {
            await pubSubAdapter.publishEvent('package_task', { videoId: id });
        }
    }
    
    return c.json({ success: true, isFullyComplete });
  });

  // 6. A new package is complete: its folder and its keys take effect together (called by packager)
  router.post('/:id/package', zValidator('json', PackageSchema), async (c) => {
    const id = c.req.param('id');
    const { version, keyId, key } = c.req.valid('json');

    const video = UUID.test(id) ? await videoRepo.getVideo(id) : undefined;
    if (!video) return c.json({ error: 'Not found' }, 404);

    await videoRepo.updateMetadata(id, { ...video.metadata, package: version, drm_key_id: keyId, drm_key: key });
    return c.json({ success: true });
  });

  // 7. Get DRM keys for a video (called by frontend player)
  router.get('/:id/drm-keys', async (c) => {
    const id = c.req.param('id');
    const video = await videoRepo.getVideo(id);
    if (!video) return c.json({ error: 'Not found' }, 404);

    const md: any = video.metadata || {};
    if (!md.drm_key_id || !md.drm_key) {
      return c.json({ error: 'No DRM keys found' }, 404);
    }

    // Convert hex keys to base64url (what dash.js clearkeys expects)
    const hexToBase64Url = (hex: string): string => {
      const bytes = new Uint8Array(hex.match(/.{1,2}/g)!.map(b => parseInt(b, 16)));
      const base64 = btoa(String.fromCharCode(...bytes));
      return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    };

    return c.json({
      keyId: hexToBase64Url(md.drm_key_id),
      key: hexToBase64Url(md.drm_key),
    });
  });

  // 7b. Get the raw 16-byte key (fetched by native HLS players: Safari and iPhones)
  router.get('/:id/drm-key', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);

    const video = await videoRepo.getVideo(id);
    const key = (video?.metadata as any)?.drm_key;
    if (!key) return c.json({ error: 'Not found' }, 404);

    c.header('Content-Type', 'application/octet-stream');
    // Packaging a video again gives it a new key
    c.header('Cache-Control', 'no-store');
    return c.body(new Uint8Array(Buffer.from(key, 'hex')).buffer);
  });

  // 8. Store video metadata (called by analyzer service)
  router.post('/:id/metadata', async (c) => {
    const id = c.req.param('id');
    const body = await c.req.json();
    
    const video = await videoRepo.getVideo(id);
    if (!video) return c.json({ error: 'Not found' }, 404);

    const existing: any = video.metadata || {};
    const { filmed_at, ...found } = body;
    await videoRepo.updateMetadata(id, { ...existing, ...found });
    await library.setFilmedAt(id, filmed_at);
    console.log(`Stored metadata for video ${id}`);
    return c.json({ success: true });
  });

  // 9. The filming date alone, for videos from before there was one (called by the analyzer's backfill)
  router.post('/:id/filmed-at', async (c) => {
    const id = c.req.param('id');
    if (!UUID.test(id)) return c.json({ error: 'Not found' }, 404);
    await library.setFilmedAt(id, (await c.req.json()).filmed_at);
    return c.json({ success: true });
  });

  return router;
}
