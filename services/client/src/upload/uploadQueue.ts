import type { KeptFiles } from './keptFiles';
import { RequestError, retrying, UnreadableFile, runUpload, type Transport } from './runUpload';

/** What the browser remembers of an upload */
interface Remembered {
  /** Under this name the copy of the file is kept */
  key: string;
  /** Of the upload in the API. Null until its turn comes. */
  id: string | null;
  name: string;
  size: number;
  type: string;
  fingerprint: string | null;
  /** What the API has for certain, so that a refresh shows it at once */
  stored: number;
  /** Set once everything has arrived */
  videoId?: string;
}

export interface Upload extends Remembered {
  /** needs-file: the browser kept no copy, so the visitor has to choose the file again */
  phase: 'next' | 'sending' | 'waiting' | 'needs-file' | 'failed' | 'done';
  sent: number;
  /** Bytes a second, once there is enough to measure */
  speed?: number;
  error?: string;
  /** The browser has no copy (yet), so a refresh would need the file again */
  unsafe?: boolean;
  /** The API no longer had the parts from before */
  startedOver?: boolean;
  /** Chosen to continue this upload, but it is another file */
  other?: File;
}

export interface QueueState {
  uploads: Upload[];
  /** Another tab is uploading. Two at once would send the same pieces twice. */
  elsewhere: boolean;
}

export interface Surroundings {
  transport: Transport;
  create: (file: { name: string; size: number; type: string }) => Promise<string>;
  cancel: (id: string) => Promise<unknown>;
  kept: KeptFiles;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  fingerprint: (file: Blob) => Promise<string | null>;
  wait: (ms: number) => Promise<void>;
  /** Resolves when no other tab is uploading. Calls `onBusy` when it has to wait for that. */
  alone: (onBusy: () => void, signal: AbortSignal) => Promise<void>;
}

const KEY = 'uploads';
/** Of the version that knew one upload */
const OLD_KEY = 'unfinished-upload';
/** The same as in the API */
export const MAX_SIZE = 2 * 1024 ** 3;
/** Copies take room on the disk next to the files themselves */
export const KEEP_AT_MOST = 4 * 1024 ** 3;
const SHOW_EVERY = 200;
const SPEED_OVER = 15_000;
const COPY_TAKES = 2000;

/** Uploads one file after another. The list, and copies of the first files, survive a refresh. */
export class UploadQueue {
  private state: QueueState = { uploads: [], elsewhere: false };
  private readonly listeners = new Set<() => void>();
  private readonly files = new Map<string, Blob>();
  private readonly copied = new Set<string>();
  /** These are sent from the copy, not from the file that was chosen */
  private readonly fromCopy = new Set<string>();
  /** The browser refused to keep these */
  private readonly noCopy = new Set<string>();
  private readonly closing = new AbortController();
  private running: { key: string; control: AbortController } | null = null;
  private copying = false;
  private ready = false;
  private started: () => void = () => {};
  private readonly opened = new Promise<void>(resolve => { this.started = resolve; });
  /** Called when a file has arrived and its video exists */
  onDone: () => void = () => {};

  constructor(private readonly around: Surroundings) {
    // Before anything is asked, so that the first thing a visitor sees after a refresh is how far it was
    this.state = { uploads: this.read(), elsewhere: false };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getState = () => this.state;

  async open() {
    try {
      await this.around.alone(() => this.set({ ...this.state, elsewhere: true }), this.closing.signal);
    } catch { return; } // Closed while waiting
    // Again: another tab may have gone on until now
    const uploads = this.read();
    const keys = new Set(uploads.map(u => u.key));
    for (const key of await this.around.kept.keys()) {
      if (keys.has(key)) this.copied.add(key); else await this.around.kept.remove(key);
    }
    for (const upload of uploads) {
      if (upload.videoId) continue;
      const file = await this.around.kept.get(upload.key, upload.size);
      if (file) this.useCopy(upload.key, file); else upload.phase = 'needs-file';
    }
    if (this.closing.signal.aborted) return;
    this.ready = true;
    this.set({ uploads, elsewhere: false });
    this.started();
    try { this.around.storage.removeItem(OLD_KEY); } catch { /* No storage */ }
    this.next();
    for (const { key, id, phase } of uploads) {
      if (phase === 'needs-file' && id) this.around.transport.offset(id).then(sent => this.change(key, { sent, stored: sent }), () => {});
    }
  }

  close() {
    this.closing.abort();
    this.running?.control.abort();
  }

  /** Adds files at the end. One that an earlier upload still needs goes on with that one. */
  async add(files: File[]) {
    if (!files.length) return;
    // Chosen in the first moment after the page has opened
    await this.opened;
    if (this.state.uploads.every(u => u.phase === 'done')) this.set({ ...this.state, uploads: [] });
    for (const file of files) {
      const fingerprint = await this.around.fingerprint(file).catch(() => null);
      const known = this.state.uploads.find(u => u.phase !== 'done' && u.size === file.size && u.fingerprint === fingerprint && (fingerprint || u.name === file.name));
      if (known) {
        this.files.set(known.key, file);
        this.fromCopy.delete(known.key);
        if (known.phase === 'needs-file' || known.phase === 'failed') this.change(known.key, { phase: 'next', error: undefined, other: undefined });
      } else {
        const upload: Upload = { key: newKey(), id: null, name: file.name, size: file.size, type: file.type, fingerprint, phase: 'next', sent: 0, stored: 0 };
        if (file.size > MAX_SIZE) Object.assign(upload, { phase: 'failed', error: 'This file is larger than 2 GB, so OpenVOD can not take it.' });
        else this.files.set(upload.key, file);
        this.set({ ...this.state, uploads: [...this.state.uploads, upload] });
      }
      void this.keepCopies();
      this.next();
    }
  }

  /**
   * Goes on with an upload whose file is gone from the browser. Parts of different files are never joined:
   * if this is another one, the visitor decides.
   */
  async continueWith(key: string, file: File) {
    await this.opened;
    const upload = this.find(key);
    if (!upload) return;
    const fingerprint = await this.around.fingerprint(file).catch(() => null);
    const same = upload.size === file.size && upload.fingerprint === fingerprint && (fingerprint || upload.name === file.name);
    if (!same) return this.change(key, { other: file });
    this.files.set(key, file);
    this.fromCopy.delete(key);
    this.change(key, { phase: 'next', other: undefined });
    void this.keepCopies();
    this.next();
  }

  /** Uploads the other file from its start, in place of the one that can not go on */
  async startOver(key: string) {
    const other = this.find(key)?.other;
    if (!other) return;
    await this.remove(key);
    await this.add([other]);
  }

  canRetry = (upload: Upload) => upload.phase === 'failed' && this.files.has(upload.key);

  retry(key: string) {
    this.change(key, { phase: 'next', error: undefined });
    this.next();
  }

  /** Stops an upload, or takes a finished one off the list. Its video stays. */
  async remove(key: string) {
    const upload = this.find(key);
    if (!upload || !this.ready) return;
    if (this.running?.key === key) { this.running.control.abort(); this.running = null; }
    this.set({ ...this.state, uploads: this.state.uploads.filter(u => u.key !== key) });
    this.next();
    await this.forgetFile(key);
    // Without an answer the API removes the pieces after a day
    if (upload.id && !upload.videoId) await this.around.cancel(upload.id).catch(() => {});
  }

  clearDone = () => this.set({ ...this.state, uploads: this.state.uploads.filter(u => u.phase !== 'done') });

  private next() {
    if (!this.ready || this.running) return;
    const upload = this.state.uploads.find(u => u.phase === 'next' && this.files.has(u.key));
    if (!upload) return;
    const control = new AbortController();
    this.running = { key: upload.key, control };
    void this.run(upload.key, this.files.get(upload.key)!, control.signal);
  }

  private async run(key: string, file: Blob, signal: AbortSignal) {
    const { transport, create, cancel, wait } = this.around;
    let speed = new Speed();
    const patience = {
      signal, wait,
      onWaiting: (waiting: boolean) => {
        if (signal.aborted) return;
        // The time without a connection says nothing about the speed after it
        if (waiting) { speed = new Speed(); this.change(key, { phase: 'waiting', speed: undefined }); }
        else if (this.find(key)?.phase !== 'sending') this.change(key, { phase: 'sending' });
      },
    };
    let shown = 0;
    let known = -1;
    const onProgress = (sent: number, stored: number) => {
      const now = Date.now();
      speed.add(now, sent);
      if (signal.aborted || (now - shown < SHOW_EVERY && sent < file.size && stored === known)) return;
      [shown, known] = [now, stored];
      this.change(key, { sent, stored, speed: speed.get(now) });
    };
    try {
      this.change(key, { phase: 'sending' });
      let { id, name, size, type } = this.find(key)!;
      for (let again = !!id; ; again = false) {
        if (!id) {
          id = await retrying(() => create({ name, size, type }), patience);
          if (signal.aborted) { void cancel(id).catch(() => {}); return; }
          this.change(key, { id });
        }
        try {
          const video = await runUpload(id, file, { ...patience, transport, onProgress });
          this.change(key, { phase: 'done', videoId: video.id, sent: size, stored: size, speed: undefined });
          break;
        } catch (err) {
          // The API has removed the pieces after a day. The file is here, so it starts again.
          if (signal.aborted || !again || !(err instanceof RequestError && err.status === 404)) throw err;
          id = null;
          this.change(key, { id, sent: 0, stored: 0, speed: undefined, startedOver: true });
        }
      }
      this.onDone();
      await this.forgetFile(key);
      void this.keepCopies();
    } catch (err: any) {
      if (signal.aborted) return;
      if (err instanceof UnreadableFile) {
        // Safari also says this while the page is closing, so the copy has to stay
        const copy = this.fromCopy.has(key) ? null : await this.around.kept.get(key, file.size);
        if (copy) this.useCopy(key, copy); else this.files.delete(key);
        this.change(key, { phase: copy ? 'next' : 'needs-file', speed: undefined, unsafe: false });
      } else {
        this.change(key, { phase: 'failed', error: err.message, speed: undefined });
        await this.dropCopy(key);
      }
    }
    if (this.running?.key === key) this.running = null;
    this.next();
  }

  /** Copies the files that come next, as many as there is room for, and marks those without a copy */
  private async keepCopies() {
    if (this.copying) return;
    this.copying = true;
    for (;;) {
      let room = KEEP_AT_MOST;
      const waiting = this.state.uploads.filter(u => this.files.has(u.key) && u.phase !== 'failed' && u.phase !== 'done');
      const fitting = waiting.filter(u => !this.noCopy.has(u.key) && (room -= u.size) >= 0);
      for (const upload of waiting) if (!fitting.includes(upload)) this.mark(upload.key, true);
      const upload = fitting.find(u => !this.copied.has(u.key));
      if (!upload) break;
      const { key } = upload;
      // Mostly it takes a moment, which is not worth a warning
      const slow = setTimeout(() => this.mark(key, true), COPY_TAKES);
      try {
        await this.around.kept.put(key, this.files.get(key)!);
        this.copied.add(key);
        this.mark(key, false);
        // Finished or cancelled while copying
        if (!this.files.has(key)) await this.dropCopy(key);
      } catch (err) {
        console.warn('No copy of the file for after a refresh:', err);
        this.noCopy.add(key);
      }
      clearTimeout(slow);
    }
    this.copying = false;
  }

  private mark(key: string, unsafe: boolean) {
    if (!!this.find(key)?.unsafe !== unsafe) this.change(key, { unsafe });
  }

  private useCopy(key: string, copy: Blob) {
    this.files.set(key, copy);
    this.fromCopy.add(key);
  }

  private async forgetFile(key: string) {
    this.files.delete(key);
    await this.dropCopy(key);
  }

  private async dropCopy(key: string) {
    this.copied.delete(key);
    this.fromCopy.delete(key);
    await this.around.kept.remove(key);
  }

  private find = (key: string) => this.state.uploads.find(u => u.key === key);

  private change(key: string, change: Partial<Upload>) {
    if (this.find(key)) this.set({ ...this.state, uploads: this.state.uploads.map(u => (u.key === key ? { ...u, ...change } : u)) });
  }

  private set(state: QueueState) {
    this.state = state;
    if (this.ready && !this.closing.signal.aborted) this.write();
    for (const listener of this.listeners) listener();
  }

  private write() {
    const remembered: Remembered[] = this.state.uploads.filter(u => u.phase !== 'failed')
      .map(({ key, id, name, size, type, fingerprint, stored, videoId }) => ({ key, id, name, size, type, fingerprint, stored, videoId }));
    try {
      const text = JSON.stringify(remembered);
      if (text !== this.around.storage.getItem(KEY)) this.around.storage.setItem(KEY, text);
    } catch { /* No storage, nothing remembered */ }
  }

  private read(): Upload[] {
    const parsed = (key: string) => { try { return JSON.parse(this.around.storage.getItem(key) ?? 'null'); } catch { return null; } };
    const old = parsed(OLD_KEY);
    const remembered: Remembered[] = [...(old?.id ? [{ type: 'video/mp4', ...old, key: old.id }] : []), ...(parsed(KEY) ?? [])];
    return remembered.map(u => ({ ...u, phase: u.videoId ? 'done' : 'next', stored: u.stored ?? 0, sent: u.videoId ? u.size : u.stored ?? 0 }));
  }
}

/** From what was sent in the last seconds */
class Speed {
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

const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
