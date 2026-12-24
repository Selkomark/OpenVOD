export interface VideoData {
  id: string;
  filename: string;
  gcs_path: string;
  size_bytes: string;
  status: 'UPLOADED' | 'ANALYZING' | 'TRANSCODING' | 'TRANSCODED' | 'PACKAGING' | 'PACKAGED' | 'THUMBNAILING' | 'READY_TO_PUBLISH' | 'PUBLISHED' | 'ERROR';
  /** Folder of the playlists */
  stream_path: string;
  /** Only on a single video */
  progress?: {
    step: VideoData['status'];
    failure?: string;
    stalled?: boolean;
  };
  metadata?: {
    target_resolutions?: number[];
    width?: number;
    height?: number;
    duration?: number;
    resolution_label?: string;
  };
  created_at: string;
  updated_at: string;
}

export class NotFoundError extends Error {}

const API_BASE = '/api/videos';

export async function pollVideoStatus(id: string) {
  const res = await fetch(`${API_BASE}/${id}`);
  if (res.status === 404) throw new NotFoundError();
  if (!res.ok) throw new Error('Failed to fetch status');
  return res.json() as Promise<VideoData>;
}

export async function retryVideo(id: string) {
  const res = await fetch(`${API_BASE}/${id}/retry`, { method: 'POST' });
  // 409: it went on by itself in the meantime
  if (!res.ok && res.status !== 409) throw new Error('Could not start another try. Please try again in a moment.');
}

export async function fetchAllVideos() {
  const res = await fetch(API_BASE);
  if (!res.ok) throw new Error('Failed to fetch video list');
  return res.json() as Promise<VideoData[]>;
}
