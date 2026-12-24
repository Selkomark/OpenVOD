import type { Video } from '../repositories/VideoRepository';
import type { WatchProgress } from '../repositories/WatchingRepository';
import type { Progress } from './progress';
import type { TranscodeProgress } from './transcodeProgress';

export const FRAMES = 20;
const day = (date: Date | string) => new Date(date).toISOString().slice(0, 10);

// Videos packaged before there were versions are in the folder itself
const streamPath = (video: Video) => ['/storage/packaged', video.id, (video.metadata as any)?.package].filter(Boolean).join('/');

/** The preview pictures come in the sizes of the video: the smallest that is sharp enough, or else the largest */
function pictureSize(video: Video, wanted: number) {
  const sizes = [...((video.metadata as any)?.target_resolutions ?? [1080])].sort((a: number, b: number) => a - b);
  return sizes.find((size: number) => size >= wanted) ?? sizes[sizes.length - 1] ?? 1080;
}

function coverUrl(video: Video, wanted: number) {
  if (video.cover?.startsWith('own:')) return `/storage/covers/${video.id}/${video.cover.slice(4)}.jpg`;
  if (video.status !== 'PUBLISHED') return null;
  return `/storage/thumbnails/${video.id}/${pictureSize(video, wanted)}p/${video.cover ?? '01'}.jpeg`;
}

/** A video as the pages get it: without paths on the disk and without its key */
export function videoView(video: Video, progress?: Progress & Partial<ReturnType<TranscodeProgress['describe']>>) {
  const { drm_key, drm_key_id, ...metadata } = (video.metadata ?? {}) as Record<string, any>;
  return {
    id: video.id,
    title: video.title || video.filename,
    description: video.description ?? '',
    filmed_at: video.filmed_at ?? day(video.created_at),
    filename: video.filename,
    size_bytes: video.size_bytes,
    status: video.status,
    created_at: video.created_at,
    updated_at: video.updated_at,
    deleted_at: video.deleted_at ?? null,
    /** False once the visitor has deleted it */
    has_original: !video.original_deleted_at,
    /** When the original was copied to the second disk */
    copied_at: video.copied_at ?? null,
    metadata,
    stream_path: streamPath(video),
    cover: video.cover ?? null,
    cover_url: coverUrl(video, 360),
    cover_large_url: coverUrl(video, 720),
    /** Folder of the preview pictures 01.jpeg to 20.jpeg */
    frames_path: video.status === 'PUBLISHED' ? `/storage/thumbnails/${video.id}/${pictureSize(video, 360)}p` : null,
    progress,
  };
}

export function watchView(watch?: WatchProgress) {
  return watch
    ? { position: watch.position, device: watch.device, watched: !!watch.watched_at, updated_at: watch.updated_at }
    : { position: 0, device: '', watched: false, updated_at: null };
}
