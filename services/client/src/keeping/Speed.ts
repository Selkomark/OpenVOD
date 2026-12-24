const SPEED_OVER = 15_000;

/** Of an upload or a download, from what was sent or loaded in the last seconds */
export class Speed {
  private samples: [number, number][] = [];
  private at = 0;
  private value?: number;

  add(now: number, bytes: number) {
    // Back at an earlier piece after a lost connection
    if (bytes < (this.samples[this.samples.length - 1]?.[1] ?? 0)) this.samples = [];
    this.samples.push([now, bytes]);
    while (now - this.samples[0]![0] > SPEED_OVER) this.samples.shift();
  }

  /** Calculated once a second, so that it can be read */
  get(now: number) {
    const first = this.samples[0]!;
    const last = this.samples[this.samples.length - 1]!;
    const seconds = (last[0] - first[0]) / 1000;
    if (seconds > 3 && now - this.at > 1000) [this.at, this.value] = [now, (last[1] - first[1]) / seconds || undefined];
    return this.value;
  }
}
