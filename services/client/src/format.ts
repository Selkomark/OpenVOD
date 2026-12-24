/** 8:24, or 1:02:03 */
export function formatDuration(seconds: number) {
  const s = Math.floor(Math.max(0, seconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor(s / 60) % 60;
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

/** In units of 1000, as disks are sold */
export function formatSize(bytes: number) {
  if (bytes >= 1e10) return `${Math.round(bytes / 1e9)} GB`;
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export function formatSpeed(bytesPerSecond: number) {
  return bytesPerSecond < 1e6 ? `${Math.max(1, Math.round(bytesPerSecond / 1e3))} KB/s` : `${(bytesPerSecond / 1e6).toFixed(1)} MB/s`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Jun 6, 2026" from "2026-06-06", without a time zone that could change the day */
export function formatDay(day: string, long = false) {
  const [year, month, date] = day.split('-').map(Number);
  const name = MONTHS[month! - 1] ?? '';
  return `${long ? name : name.slice(0, 3)} ${date}, ${year}`;
}

/** The day of a moment, where the visitor is */
export function localDay(time: string) {
  const date = new Date(time);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export function formatTimeLeft(seconds: number) {
  if (seconds < 60) return 'less than a minute left';
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? `about ${minutes} min left` : `about ${Math.round(minutes / 60)} hours left`;
}

/** What is left of a video: "5 min left" */
export function formatRemaining(seconds: number) {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec left`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`;
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
