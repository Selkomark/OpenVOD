import { TooOften } from './attempts';
import { NoRoom } from './room';
import { Killed } from './turn';

/** What the visitor reads about a failed step */
export function failureText(what: string, err: unknown): string {
  if (err instanceof NoRoom) return `${what} ${err.message}`;
  if (err instanceof Killed) return `${what} It needed more memory than it may use (CONVERT_MEMORY).`;
  if (err instanceof TooOften) return `${what} The service stopped each time it worked on this video.`;
  return what;
}
