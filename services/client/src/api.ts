export type VideoStatus = 'UPLOADED' | 'ANALYZING' | 'TRANSCODING' | 'TRANSCODED' | 'PACKAGING' | 'PACKAGED' | 'THUMBNAILING' | 'READY_TO_PUBLISH' | 'PUBLISHED' | 'ERROR';

export interface VideoData {
  id: string;
  title: string;
  description: string;
  /** YYYY-MM-DD */
  filmed_at: string;
  filename: string;
  size_bytes: string;
  status: VideoStatus;
  has_original: boolean;
  /** Folder of the playlists */
  stream_path: string;
  /** The number of a preview picture, "own:…" for an own picture, or null for the first preview picture */
  cover: string | null;
  cover_url: string | null;
  cover_large_url: string | null;
  frames_path: string | null;
  progress?: {
    step: VideoStatus;
    failure?: string;
    stalled?: boolean;
    percent?: number;
    seconds_left?: number;
    copies?: { done: number; total: number };
  };
  metadata: {
    target_resolutions?: number[];
    width?: number;
    height?: number;
    duration?: number;
    resolution_label?: string;
  };
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TrashedVideo extends VideoData {
  purge_at: string;
}

export interface Usage {
  original: number;
  streaming: number;
  converted: number;
  pictures: number;
}

export interface StorageUse {
  /** Null when it can not be measured */
  disk: { total: number; free: number } | null;
  total: Usage;
  videos: Record<string, Usage>;
}

export class NotFoundError extends Error {}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  if (body instanceof Blob) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers = { 'Content-Type': 'application/json' }; }

  const res = await fetch(`/api${path}`, init).catch(() => { throw new Error('vod could not be reached. Is the Mac awake?'); });
  const answer = await res.json().catch(() => null);
  if (res.status === 404) throw new NotFoundError(answer?.error ?? 'Not found');
  if (!res.ok || answer === null) throw new Error(answer?.error ?? `vod did not answer (${res.status})`);
  return answer;
}

export const fetchVideos = () => request<VideoData[]>('/videos');
export const fetchVideo = (id: string) => request<VideoData>(`/videos/${id}`);
export const editVideo = (id: string, change: Partial<Pick<VideoData, 'title' | 'description' | 'filmed_at' | 'cover'>>) => request(`/videos/${id}`, 'PATCH', change);
export const uploadCover = (id: string, picture: Blob) => request(`/videos/${id}/cover`, 'PUT', picture);
export const fetchTrash = () => request<TrashedVideo[]>('/trash');
export const moveToTrash = (ids: string[]) => request<{ ids: string[] }>('/trash', 'POST', { ids });
export const restoreVideos = (ids: string[]) => request<{ ids: string[] }>('/trash/restore', 'POST', { ids });
export const purgeVideos = (ids: string[]) => request<{ ids: string[] }>('/trash/purge', 'POST', { ids });
export const deleteOriginals = (ids: string[]) => request<{ deleted: string[]; refused: string[] }>('/originals/delete', 'POST', { ids });
export const fetchStorageUse = () => request<StorageUse>('/storage-use');

export async function retryVideo(id: string) {
  const res = await fetch(`/api/videos/${id}/retry`, { method: 'POST' });
  // 409: it went on by itself in the meantime
  if (!res.ok && res.status !== 409) throw new Error('Could not start another try. Please try again in a moment.');
}

export const downloadUrl = (id: string) => `/api/videos/${id}/download`;
export const originalUrl = (id: string) => `/api/videos/${id}/original`;

/** The size of the copy to download: the same rule as in the API, the largest up to 1080p */
export function downloadSize(video: VideoData) {
  const sizes = video.metadata.target_resolutions ?? [];
  const small = sizes.filter(size => size <= 1080);
  return small.length ? Math.max(...small) : sizes.length ? Math.min(...sizes) : null;
}
