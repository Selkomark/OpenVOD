/** How much of a video ffmpeg has converted, 0 to 1, from a piece of its `-progress` output, or null */
export function partDone(output: string, duration: number): number | null {
  const times = [...output.matchAll(/^out_time_us=(\d+)$/gm)];
  const last = times[times.length - 1]?.[1];
  return last && duration > 0 ? Math.min(1, Number(last) / 1e6 / duration) : null;
}
