export class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async post(path: string, body: any): Promise<void> {
    const url = `${this.baseUrl}${path}`;
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (err) {
      console.error(`API callback to ${url} failed:`, err);
    }
  }

  /** Tells that a long step is still running, and how much of this size is done (0 to 1) */
  async heartbeat(videoId: string, resolution: number, done: number): Promise<void> {
    await this.post(`/${videoId}/heartbeat`, { resolution, done });
  }

  /** Null when the video was deleted meanwhile */
  async getVideo(videoId: string): Promise<{ status: string; metadata: { completed_resolutions?: number[] } } | null> {
    const res = await fetch(`${this.baseUrl}/${videoId}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`The API did not answer: ${res.status}`);
    return res.json() as any;
  }

  /** The largest copy that the visitor wants to keep, or null. Fails without an answer, so that the task is tried again. */
  async getHighestQuality(): Promise<number | null> {
    const res = await fetch(new URL('/api/settings', this.baseUrl));
    if (!res.ok) throw new Error(`The settings could not be read (${res.status})`);
    return ((await res.json()) as { highest_quality: number | null }).highest_quality;
  }

  async updateStatus(videoId: string, status: string, details?: string): Promise<void> {
    const payload: any = { status };
    if (details) payload.details = details;
    await this.post(`/${videoId}/status`, payload);
  }

  async postRenditionTargets(videoId: string, targets: number[]): Promise<void> {
    await this.post(`/${videoId}/rendition-targets`, { targets });
  }

  async postRenditionComplete(videoId: string, resolution: number): Promise<void> {
    await this.post(`/${videoId}/rendition-complete`, { resolution });
  }
}
