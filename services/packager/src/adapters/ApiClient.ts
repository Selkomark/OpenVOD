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

  async updateStatus(videoId: string, status: string, details?: string): Promise<void> {
    const payload: any = { status };
    if (details) payload.details = details;
    await this.post(`/${videoId}/status`, payload);
  }

  /** Tells that a long step is still running */
  async heartbeat(videoId: string): Promise<void> {
    await this.post(`/${videoId}/heartbeat`, {});
  }

  /** Null when the video was deleted meanwhile */
  async getVideo(videoId: string): Promise<{ metadata: { target_resolutions?: number[]; package?: string } } | null> {
    const res = await fetch(`${this.baseUrl}/${videoId}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`The API did not answer: ${res.status}`);
    return res.json() as any;
  }

  /** Makes this package the one that plays. Fails loudly: without it the new files are of no use. */
  async storePackage(videoId: string, version: string, keyId: string, key: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/${videoId}/package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, keyId, key }),
    });
    if (!res.ok) throw new Error(`The API did not store the package: ${res.status}`);
  }
}
