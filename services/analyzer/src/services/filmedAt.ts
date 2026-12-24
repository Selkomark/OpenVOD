const DAY = 24 * 60 * 60 * 1000;

/**
 * The day on which a file was filmed, from its tags as ffprobe prints them, or null.
 * Cameras without a clock write 1904 or 1970, so only dates that can be true count.
 */
export function filmedAt(tags: Record<string, string | undefined>, now = Date.now()): string | null {
  // iPhones write the local time here, so its day is the one the visitor remembers. creation_time is in UTC.
  for (const text of [tags['com.apple.quicktime.creationdate'], tags.creation_time]) {
    const time = text ? Date.parse(text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : NaN;
    if (!Number.isNaN(time) && time > Date.UTC(1990, 0) && time < now + DAY) return text!.slice(0, 10);
  }
  return null;
}
