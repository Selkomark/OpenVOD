import type { KeptFiles } from '../keeping/keptFiles';
import { newKey } from '../keeping/newKey';
import { Speed } from '../keeping/Speed';
import { formatSize } from '../format';
import { retrying } from '../upload/runUpload';
import { fileName } from './fileName';
import { Changed, Gone, SignedOut, type Piece } from './loadPiece';

export const PIECE = 8 * 1024 * 1024;

interface SavedVideo {
  id: string;
  title: string;
  /** Of the file. Null until OpenVOD has told it. */
  size: number | null;
  /** The version of the file: pieces of different ones are never joined */
  etag: string;
  /** Bytes of the finished pieces, so that a refresh shows them at once */
  kept: number;
}

/** What the browser remembers of the videos that are saved together */
interface Remembered {
  key: string;
  videos: SavedVideo[];
  /** Titles of videos that were deleted meanwhile */
  gone: string[];
  /** A video was changed, so its first pieces were of no use */
  startedOver?: boolean;
  error?: string;
}

export interface Save extends Remembered {
  /** ready: everything is here, and waits for the tap that the phone wants before it opens its share sheet */
  phase: 'next' | 'loading' | 'waiting' | 'signed-out' | 'ready' | 'failed';
  loaded: number;
  /** Bytes a second, once there is enough to measure */
  speed?: number;
  /** The browser refused to keep the pieces, so they are lost with the page */
  unsafe?: boolean;
}

export interface DownloadState {
  saves: Save[];
  /** Another tab is loading. Two at once would load the same pieces twice. */
  elsewhere: boolean;
}

export interface Surroundings {
  load: (id: string, from: number, length: number, options: { signal: AbortSignal; onBytes?: (bytes: number) => void }) => Promise<Piece>;
  kept: KeptFiles;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** Bytes that the browser can still keep, or null when it does not tell */
  room: () => Promise<number | null>;
  /** Asks the browser not to throw the pieces away by itself */
  persist: () => Promise<unknown>;
  share: (files: File[]) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  /** Resolves when no other tab is loading. Calls `onBusy` when it has to wait for that. */
  alone: (onBusy: () => void, signal: AbortSignal) => Promise<void>;
}

const KEY = 'downloads';
const SHOW_EVERY = 200;
/** A video that changes all the time, or a browser that throws every piece away, must not load for ever */
const ROUNDS = 3;

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
export const totalOf = (save: Save) => sum(save.videos.map(v => v.size ?? 0));

/** Loads videos for Photos, one after another. The list and every finished piece survive a refresh. */
export class DownloadQueue {
  private state: DownloadState;
  private readonly listeners = new Set<() => void>();
  /** Names of the pieces that the browser keeps */
  private readonly have = new Set<string>();
  /** Pieces that it refused to keep */
  private readonly inMemory = new Map<string, Blob>();
  private readonly files = new Map<string, File[]>();
  private readonly closing = new AbortController();
  private running: { key: string; control: AbortController } | null = null;
  private ready = false;
  private started: () => void = () => {};
  private readonly opened = new Promise<void>(resolve => { this.started = resolve; });

  constructor(private readonly around: Surroundings) {
    // Before anything is asked, so that the first thing a visitor sees after a refresh is how far it was
    this.state = { saves: this.read(), elsewhere: false };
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
    const saves = this.read();
    for (const name of await this.around.kept.keys()) {
      const [key, id] = name.split('/');
      if (saves.some(s => s.key === key && s.videos.some(v => v.id === id))) this.have.add(name); else await this.around.kept.remove(name);
    }
    // Those that only wait for a tap are ready again without the network
    for (const save of saves) {
      if (save.phase !== 'next' || !this.complete(save)) continue;
      const files = await this.assemble(save);
      if (files) { this.files.set(save.key, files); save.phase = 'ready'; }
    }
    if (this.closing.signal.aborted) return;
    this.ready = true;
    this.set({ saves, elsewhere: false });
    this.started();
    this.next();
  }

  close() {
    this.closing.abort();
    this.running?.control.abort();
  }

  /** The save of exactly these videos */
  find = (ids: string[]) => this.state.saves.find(s => s.videos.length === ids.length && s.videos.every(v => ids.includes(v.id)));

  async add(videos: { id: string; title: string }[]) {
    // Chosen in the first moment after the page has opened
    await this.opened;
    const known = this.find(videos.map(v => v.id));
    if (known) { if (known.phase === 'failed') this.retry(known.key); return; }
    void this.around.persist().catch(() => {});
    const save: Save = { key: newKey(), videos: videos.map(({ id, title }) => ({ id, title, size: null, etag: '', kept: 0 })), gone: [], phase: 'next', loaded: 0 };
    this.set({ ...this.state, saves: [...this.state.saves, save] });
    this.next();
  }

  canRetry = (save: Save) => save.phase === 'failed' && save.videos.length > 0;

  retry(key: string) {
    this.change(key, { phase: 'next', error: undefined });
    this.next();
  }

  /** The visitor is back, and may have signed in again meanwhile */
  wake() {
    for (const save of this.state.saves) if (save.phase === 'signed-out') this.change(save.key, { phase: 'next' });
    this.next();
  }

  /** Stops a download, or takes a finished one off the list, and removes its pieces */
  async remove(key: string) {
    if (!this.ready || !this.get(key)) return;
    if (this.running?.key === key) { this.running.control.abort(); this.running = null; }
    this.set({ ...this.state, saves: this.state.saves.filter(s => s.key !== key) });
    this.files.delete(key);
    await this.removePieces(`${key}/`);
    this.next();
  }

  /**
   * Opens the share sheet. The phone allows that only right after a tap, so nothing may be waited for before it.
   * The pieces stay until the phone has taken the videos: the visitor can also close the sheet.
   */
  async share(key: string) {
    const files = this.files.get(key);
    if (!files) return;
    try {
      await this.around.share(files);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      throw new Error('The phone could not take the video this way. Try again, or save it to Files instead.');
    }
    await this.remove(key);
  }

  private next() {
    if (!this.ready || this.running || this.closing.signal.aborted) return;
    // The other ones would meet the same sign-in page
    if (this.state.saves.some(s => s.phase === 'signed-out')) return;
    const save = this.state.saves.find(s => s.phase === 'next');
    if (!save) return;
    const control = new AbortController();
    this.running = { key: save.key, control };
    void this.run(save.key, control.signal);
  }

  private async run(key: string, signal: AbortSignal) {
    let measured = new Speed();
    const patience = {
      signal, wait: this.around.wait,
      onWaiting: (waiting: boolean) => {
        if (signal.aborted) return;
        // The time without a connection says nothing about the speed after it
        if (waiting) { measured = new Speed(); this.change(key, { phase: 'waiting', speed: undefined }); }
        else if (this.get(key)?.phase !== 'loading') this.change(key, { phase: 'loading' });
      },
    };
    let shown = 0;
    const progress = (inPiece: number) => {
      const save = this.get(key);
      const now = Date.now();
      if (!save || signal.aborted) return;
      const loaded = sum(save.videos.map(v => v.kept)) + inPiece;
      measured.add(now, loaded);
      patience.onWaiting(false);
      if (inPiece && now - shown < SHOW_EVERY) return;
      shown = now;
      this.change(key, { loaded, speed: measured.get(now) });
    };
    const piece = (id: string, from: number, length: number) =>
      retrying(() => this.around.load(id, from, length, { signal, onBytes: length > 1 ? progress : undefined }), patience);

    try {
      this.count(key);
      await this.measure(key, id => piece(id, 0, 1), signal);
      for (let round = 1; ; round++) {
        for (const { id } of this.get(key)?.videos ?? []) await this.loadVideo(key, id, piece, progress, signal);
        signal.throwIfAborted();
        if (!this.get(key)!.videos.length) throw new Error(this.get(key)!.gone.length > 1 ? 'These videos no longer exist.' : 'This video no longer exists.');
        const files = await this.assemble(this.get(key)!);
        signal.throwIfAborted();
        if (files) {
          this.files.set(key, files);
          this.change(key, { phase: 'ready', speed: undefined, loaded: totalOf(this.get(key)!) });
          break;
        }
        // The browser has thrown pieces away: only those are loaded again
        if (round === ROUNDS) throw new Error('The browser does not keep the video. Save it to Files instead.');
        this.count(key);
      }
    } catch (err: any) {
      if (signal.aborted) return;
      this.change(key, err instanceof SignedOut ? { phase: 'signed-out', speed: undefined } : { phase: 'failed', error: err.message, speed: undefined });
    }
    if (this.running?.key === key) this.running = null;
    this.next();
  }

  /** Asks for the sizes that are not known yet, and whether everything fits */
  private async measure(key: string, ask: (id: string) => Promise<Piece>, signal: AbortSignal) {
    for (const { id, size } of this.get(key)!.videos) {
      if (size !== null) continue;
      try {
        const answer = await ask(id);
        this.changeVideo(key, id, { size: answer.size, etag: answer.etag });
      } catch (err) {
        if (!(err instanceof Gone)) throw err;
        await this.leaveOut(key, id);
      }
    }
    const save = this.get(key)!;
    const missing = totalOf(save) - sum(save.videos.map(v => v.kept));
    const room = await this.around.room().catch(() => null);
    signal.throwIfAborted();
    if (room !== null && missing > room) throw new Error(`There is not enough room: ${formatSize(missing)} are still needed, and the same once more in Photos. Make room on the device and try again.`);
  }

  private async loadVideo(key: string, id: string, load: (id: string, from: number, length: number) => Promise<Piece>, progress: (inPiece: number) => void, signal: AbortSignal) {
    for (let round = 1; ; round++) {
      const { size, etag } = this.video(key, id)!;
      try {
        for (let from = 0; from < size!; from += PIECE) {
          const name = pieceName(key, id, etag, from);
          if (this.have.has(name) || this.inMemory.has(name)) continue;
          const answer = await load(id, from, PIECE);
          if (answer.etag !== etag || answer.size !== size) throw new Changed();
          await this.keep(key, name, answer.bytes);
          // Cancelled while it was written
          if (signal.aborted) { if (!this.get(key)) await this.removePieces(name); signal.throwIfAborted(); }
          this.changeVideo(key, id, { kept: this.video(key, id)!.kept + answer.bytes.size });
          progress(0);
        }
        return;
      } catch (err) {
        signal.throwIfAborted();
        if (err instanceof Gone) return this.leaveOut(key, id);
        if (!(err instanceof Changed)) throw err;
        if (round === ROUNDS) throw new Error('The video is being changed. Please try again later.');
        await this.removePieces(`${key}/${id}/`);
        const now = await load(id, 0, 1);
        this.changeVideo(key, id, { size: now.size, etag: now.etag, kept: 0 });
        this.change(key, { startedOver: true });
        progress(0);
      }
    }
  }

  private async keep(key: string, name: string, bytes: Blob) {
    if (!this.get(key)?.unsafe) {
      try {
        await this.around.kept.put(name, bytes);
        this.have.add(name);
        return;
      } catch (err) {
        console.warn('The browser does not keep the download:', err);
        this.change(key, { unsafe: true });
      }
    }
    this.inMemory.set(name, bytes);
  }

  /** From the pieces on the disk, so that the page needs no memory for them. Null when some are missing. */
  private async assemble({ key, videos }: Save): Promise<File[] | null> {
    const files: File[] = [];
    let complete = true;
    for (const { id, title, size, etag } of videos) {
      const pieces: Blob[] = [];
      for (let from = 0; from < size!; from += PIECE) {
        const name = pieceName(key, id, etag, from);
        const piece = this.inMemory.get(name) ?? await this.around.kept.get(name, Math.min(PIECE, size! - from));
        if (piece) pieces.push(piece); else { this.have.delete(name); complete = false; }
      }
      files.push(new File(pieces, fileName(title, files.map(f => f.name)), { type: 'video/mp4' }));
    }
    return complete ? files : null;
  }

  private complete = ({ key, videos }: Save) => videos.length > 0 && videos.every(v => v.size !== null && this.present(key, v) === v.size);

  private present(key: string, { id, size, etag }: SavedVideo) {
    let bytes = 0;
    for (let from = 0; from < (size ?? 0); from += PIECE) {
      const name = pieceName(key, id, etag, from);
      if (this.have.has(name) || this.inMemory.has(name)) bytes += Math.min(PIECE, size! - from);
    }
    return bytes;
  }

  /** What is really there, which can be less than the browser remembers */
  private count(key: string) {
    for (const video of this.get(key)!.videos) this.changeVideo(key, video.id, { kept: this.present(key, video) });
    this.change(key, { phase: 'loading', loaded: sum(this.get(key)!.videos.map(v => v.kept)) });
  }

  private async leaveOut(key: string, id: string) {
    const save = this.get(key)!;
    this.change(key, { videos: save.videos.filter(v => v.id !== id), gone: [...save.gone, this.video(key, id)!.title] });
    await this.removePieces(`${key}/${id}/`);
  }

  private async removePieces(start: string) {
    for (const name of [...this.inMemory.keys()]) if (name.startsWith(start)) this.inMemory.delete(name);
    for (const name of [...this.have]) if (name.startsWith(start)) { this.have.delete(name); await this.around.kept.remove(name); }
  }

  private get = (key: string) => this.state.saves.find(s => s.key === key);
  private video = (key: string, id: string) => this.get(key)?.videos.find(v => v.id === id);

  private changeVideo(key: string, id: string, change: Partial<SavedVideo>) {
    const save = this.get(key);
    if (save) this.change(key, { videos: save.videos.map(v => (v.id === id ? { ...v, ...change } : v)) });
  }

  private change(key: string, change: Partial<Save>) {
    if (this.get(key)) this.set({ ...this.state, saves: this.state.saves.map(s => (s.key === key ? { ...s, ...change } : s)) });
  }

  private set(state: DownloadState) {
    this.state = state;
    if (this.ready && !this.closing.signal.aborted) this.write();
    for (const listener of this.listeners) listener();
  }

  private write() {
    const remembered: Remembered[] = this.state.saves.map(({ key, videos, gone, startedOver, error }) => ({ key, videos, gone, startedOver, error }));
    try {
      const text = JSON.stringify(remembered);
      if (text !== this.around.storage.getItem(KEY)) this.around.storage.setItem(KEY, text);
    } catch { /* No storage, nothing remembered */ }
  }

  private read(): Save[] {
    let remembered: Remembered[] = [];
    try { remembered = JSON.parse(this.around.storage.getItem(KEY) ?? '[]'); } catch { /* No storage */ }
    return remembered.map(s => ({ ...s, phase: s.error ? 'failed' : 'next', loaded: sum(s.videos.map(v => v.kept)) }));
  }
}

/** With the version of the file, so that a piece of an older one is never taken for a new one */
const pieceName = (key: string, id: string, etag: string, from: number) => `${key}/${id}/${etag}/${from / PIECE}`;
