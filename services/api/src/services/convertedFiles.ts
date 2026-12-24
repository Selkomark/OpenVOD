const LARGEST_TO_KEEP = 1080;

/**
 * Which converted file stays once a video is packaged: the packaged files are encrypted, so one plain MP4 is
 * kept to save and download, the largest up to 1080p. A video that only has larger ones keeps the smallest.
 */
export function splitConverted(sizes: number[]): { keep: number | null; remove: number[] } {
  if (!sizes.length) return { keep: null, remove: [] };
  const small = sizes.filter(size => size <= LARGEST_TO_KEEP);
  const keep = small.length ? Math.max(...small) : Math.min(...sizes);
  return { keep, remove: sizes.filter(size => size !== keep) };
}
