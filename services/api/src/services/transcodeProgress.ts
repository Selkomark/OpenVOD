interface Reports {
  /** How much of each size is done, 0 to 1 */
  parts: Map<number, number>;
  first?: { at: number; done: number };
}

/** What the transcoder reports while it works. Only kept in memory: after a restart the next report is seconds away. */
export class TranscodeProgress {
  private readonly videos = new Map<string, Reports>();

  report(id: string, size: number, part: number) {
    const reports = this.videos.get(id) ?? { parts: new Map() };
    reports.parts.set(size, Math.min(1, Math.max(0, part)));
    this.videos.set(id, reports);
  }

  forget(id: string) {
    this.videos.delete(id);
  }

  /** Large sizes take longer, about as their number of pixels */
  describe(id: string, targets: number[], completed: number[], now = Date.now()) {
    if (!targets.length) return {};
    const reports = this.videos.get(id);
    const work = (size: number) => size * size;
    const total = targets.reduce((sum, size) => sum + work(size), 0);
    const done = targets.reduce((sum, size) => sum + work(size) * (completed.includes(size) ? 1 : reports?.parts.get(size) ?? 0), 0) / total;

    let secondsLeft: number | undefined;
    if (reports) {
      reports.first ??= { at: now, done };
      const gained = done - reports.first.done;
      const seconds = (now - reports.first.at) / 1000;
      if (gained > 0.02 && seconds >= 10) secondsLeft = Math.round((seconds / gained) * (1 - done));
    }
    return { percent: Math.floor(done * 100), seconds_left: secondsLeft, copies: { done: completed.length, total: targets.length } };
  }
}
