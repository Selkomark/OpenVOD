export type VideoStatus = 'UPLOADED' | 'ANALYZING' | 'TRANSCODING' | 'TRANSCODED' | 'PACKAGING' | 'PACKAGED' | 'THUMBNAILING' | 'READY_TO_PUBLISH' | 'PUBLISHED' | 'ERROR';

export interface Watch {
  position: number;
  /** The kind of device it was last watched on */
  device: string;
  watched: boolean;
  updated_at: string | null;
}

export interface Moment {
  id: string;
  at: number;
  name: string;
}

export interface Playlist {
  id: string;
  name: string;
  /** In order, without videos in the trash */
  video_ids: string[];
}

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
  /** When the original was copied to the second disk */
  copied_at: string | null;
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
  /** Where the visitor stopped, on any device. Position 0: nothing to go on with. */
  watch: Watch;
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

async function request<T>(path: string, method = 'GET', body?: unknown, keepalive = false): Promise<T> {
  const init: RequestInit = { method, keepalive };
  if (body instanceof Blob) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers = { 'Content-Type': 'application/json' }; }

  const res = await fetch(`/api${path}`, init).catch(() => { throw new Error('OpenVOD could not be reached. Is its server on?'); });
  const answer = await res.json().catch(() => null);
  if (res.status === 404) throw new NotFoundError(answer?.error ?? 'Not found');
  if (!res.ok || answer === null) throw new Error(answer?.error ?? `OpenVOD did not answer (${res.status})`);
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

/** Also arrives when the page is being closed */
export const savePosition = (id: string, position: number, device: string) => request<Watch>(`/videos/${id}/position`, 'PUT', { position, device }, true);
export const setWatched = (id: string, watched: boolean) => request<Watch>(`/videos/${id}/watched`, 'PUT', { watched });

export const fetchMoments = (id: string) => request<Moment[]>(`/videos/${id}/moments`);
export const addMoment = (id: string, at: number, name: string) => request<Moment>(`/videos/${id}/moments`, 'POST', { at, name });
export const removeMoment = (id: string) => request(`/moments/${id}`, 'DELETE');

export const fetchPlaylists = () => request<Playlist[]>('/playlists');
export const createPlaylist = (name: string, ids?: string[]) => request<{ id: string }>('/playlists', 'POST', { name, ids });
export const renamePlaylist = (id: string, name: string) => request(`/playlists/${id}`, 'PATCH', { name });
export const deletePlaylist = (id: string) => request(`/playlists/${id}`, 'DELETE');
export const addToPlaylist = (id: string, ids: string[]) => request(`/playlists/${id}/videos`, 'POST', { ids });
export const removeFromPlaylist = (id: string, ids: string[]) => request(`/playlists/${id}/videos/remove`, 'POST', { ids });
export const orderPlaylist = (id: string, ids: string[]) => request(`/playlists/${id}/order`, 'PUT', { ids });

export interface Settings {
  /** Null: as large as the video */
  highest_quality: number | null;
}

export const fetchSettings = () => request<Settings>('/settings');
export const changeSettings = (settings: Settings) => request<Settings>('/settings', 'PUT', settings);

export interface SecondDisk {
  /** off: no folder is set. new: never used. missing: not connected, or another disk. */
  state: 'off' | 'new' | 'ready' | 'missing';
  disk: { total: number; free: number } | null;
  copied: number;
  waiting: number;
  last_copied_at: string | null;
  copying: { id: string; percent: number } | null;
  error: string | null;
}

export const fetchSecondDisk = () => request<SecondDisk>('/second-disk');
export const acceptSecondDisk = () => request<SecondDisk>('/second-disk/use', 'POST');
export const copyToSecondDisk = () => request<SecondDisk>('/second-disk/copy', 'POST');

/** Keeping the server awake. Only a helper on the server itself can do that, and it follows this setting. */
export interface Awake {
  enabled: boolean;
  /** Null when no helper has reported in the last minutes */
  helper: { on_power: boolean; awake: boolean } | null;
}

export const fetchAwake = () => request<Awake>('/awake');
export const setAwake = (enabled: boolean) => request<Awake>('/awake', 'PUT', { enabled });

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
