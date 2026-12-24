import { deviceName } from '../watching/device';

const device = deviceName();

/** iPhones and iPads put a download in Files. Only their share sheet can put a video in Photos. */
export const keepsInPhotos = (device === 'iPhone' || device === 'iPad') && canShareVideos();

function canShareVideos() {
  try { return navigator.canShare?.({ files: [new File(['.'], 'video.mp4', { type: 'video/mp4' })] }) ?? false; } catch { return false; }
}
