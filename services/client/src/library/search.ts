import type { VideoData } from '../api';
import { formatDay } from '../format';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Videos that contain every word, in the title, the description, the file name, a playlist or the date */
export function searchVideos<T extends VideoData>(videos: T[], query: string, playlistsOf: (id: string) => string[] = () => []): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return videos;
  return videos.filter(video => {
    const text = plain([video.title, video.description, video.filename, ...playlistsOf(video.id), formatDay(video.filmed_at, true), video.filmed_at].join(' '));
    return words.every(word => text.includes(word));
  });
}

/** Last filmed first, and of one day the last uploaded */
export const newestFirst = (a: VideoData, b: VideoData) => b.filmed_at.localeCompare(a.filmed_at) || b.created_at.localeCompare(a.created_at);

/** Started and not finished, last watched first */
export const toContinue = (videos: VideoData[]) => videos
  .filter(v => v.status === 'PUBLISHED' && v.watch.position > 0)
  .sort((a, b) => (b.watch.updated_at ?? '').localeCompare(a.watch.updated_at ?? ''));
