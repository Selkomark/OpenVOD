import { expect, test } from 'vitest';
import { RequestError } from './runUpload';
import { summarize } from './summarize';
import { MAX_SIZE, UploadQueue, type Surroundings } from './uploadQueue';

const video = (name: string, size = 10) => new File([new Uint8Array(size)], name, { type: 'video/mp4' });

interface World {
  stored: Map<string, number>;
  copies: Map<string, Blob>;
  texts: Map<string, string>;
  created: string[];
  cancelled: string[];
  active: number;
  most: number;
  /** Uploads wait here until a test lets them go on */
  gate: Promise<void>;
  noRoom: boolean;
  /** The name that the API refuses */
  refuse: string;
  around: Surroundings;
}

/** A browser and an API that outlive the queue, as they do when a page is refreshed */
function world() {
  const stored = new Map<string, number>();
  const copies = new Map<string, Blob>();
  const texts = new Map<string, string>();
  const w: World = {
    stored, copies, texts, created: [], cancelled: [], active: 0, most: 0,
    gate: Promise.resolve(), noRoom: false, refuse: '',
    around: {
      create: async ({ name }) => {
        if (w.refuse === name) throw new RequestError(400, 'Invalid file type');
        w.created.push(name);
        stored.set(`id-${name}`, 0);
        return `id-${name}`;
      },
      cancel: async (id) => { w.cancelled.push(id); stored.delete(id); },
      transport: {
        offset: async (id) => { if (!stored.has(id)) throw new RequestError(404, 'gone'); return stored.get(id)!; },
        send: async (id, offset, piece) => {
          w.most = Math.max(w.most, ++w.active);
          await w.gate;
          w.active--;
          stored.set(id, offset + piece.size);
          return offset + piece.size;
        },
        finish: async (id) => ({ id: `video-of-${id}` }),
      },
      kept: {
        put: async (key, file) => { if (w.noRoom) throw new Error('QuotaExceededError'); copies.set(key, file); },
        get: async (key) => copies.get(key) ?? null,
        remove: async (key) => { copies.delete(key); },
        keys: async () => [...copies.keys()],
      },
      storage: { getItem: key => texts.get(key) ?? null, setItem: (key, text) => { texts.set(key, text); }, removeItem: key => { texts.delete(key); } },
      fingerprint: async (file) => `${(file as File).name}`,
      wait: async () => {},
      alone: async () => {},
    },
  };
  return w;
}

const settle = () => new Promise(r => setTimeout(r, 20));
const phases = (queue: UploadQueue) => queue.getState().uploads.map(u => `${u.name} ${u.phase}`);
async function opened(w: ReturnType<typeof world>) {
  const queue = new UploadQueue(w.around);
  await queue.open();
  await settle();
  return queue;
}
/** Never opens: the page is closed while the upload runs */
const never = () => new Promise<void>(() => {});

test('uploads one after another, and goes on after one that fails', async () => {
  const w = world();
  w.refuse = 'b';
  const queue = await opened(w);
  await queue.add([video('a'), video('b'), video('c')]);
  await settle();
  expect(phases(queue)).toEqual(['a done', 'b failed', 'c done']);
  expect(w.most).toBe(1);
  expect(w.copies.size).toBe(0);
  w.refuse = '';
  expect(queue.canRetry(queue.getState().uploads[1]!)).toBe(true);
  queue.retry(queue.getState().uploads[1]!.key);
  await settle();
  expect(phases(queue)).toEqual(['a done', 'b done', 'c done']);
});

test('goes on by itself after a refresh', async () => {
  const w = world();
  w.gate = never();
  const before = await opened(w);
  await before.add([video('a'), video('b')]);
  await settle();
  before.close();
  w.gate = Promise.resolve();
  const after = await opened(w);
  expect(phases(after)).toEqual(['a done', 'b done']);
  // The first one was not started again
  expect(w.created).toEqual(['a', 'b']);
});

test('asks for the file again when the browser had no room, and uploads the others meanwhile', async () => {
  const w = world();
  w.gate = never();
  w.noRoom = true;
  const before = await opened(w);
  await before.add([video('a')]);
  await settle();
  before.close();
  w.stored.set('id-a', 4);
  w.gate = Promise.resolve();
  const after = await opened(w);
  expect(after.getState().uploads[0]).toMatchObject({ phase: 'needs-file', sent: 4 });
  await after.add([video('b')]);
  await settle();
  expect(phases(after)).toEqual(['a needs-file', 'b done']);
  await after.add([video('a')]);
  await settle();
  expect(phases(after)).toEqual(['a done', 'b done']);
  expect(w.created).toEqual(['a', 'b']);
});

test('starts again when the API has thrown the pieces away', async () => {
  const w = world();
  w.gate = never();
  const before = await opened(w);
  await before.add([video('a')]);
  await settle();
  before.close();
  w.stored.clear();
  w.gate = Promise.resolve();
  expect(phases(await opened(w))).toEqual(['a done']);
  expect(w.created).toEqual(['a', 'a']);
});

test('cancels the running one, tells the API and takes the next', async () => {
  const w = world();
  w.gate = never();
  const queue = await opened(w);
  await queue.add([video('a'), video('b')]);
  await settle();
  w.gate = Promise.resolve();
  await queue.remove(queue.getState().uploads[0]!.key);
  await settle();
  expect(phases(queue)).toEqual(['b done']);
  expect(w.cancelled).toEqual(['id-a']);
  expect(w.copies.size).toBe(0);
});

test('takes a file once, also when it is chosen twice', async () => {
  const w = world();
  w.gate = never();
  const queue = await opened(w);
  await queue.add([video('a')]);
  await queue.add([video('a'), video('b')]);
  expect(queue.getState().uploads.map(u => u.name)).toEqual(['a', 'b']);
});

test('refuses a file that is too large at once', async () => {
  const w = world();
  const queue = await opened(w);
  const large = video('large');
  Object.defineProperty(large, 'size', { value: MAX_SIZE + 1 });
  await queue.add([large]);
  await settle();
  expect(phases(queue)).toEqual(['large failed']);
  expect(queue.canRetry(queue.getState().uploads[0]!)).toBe(false);
  expect(w.created).toEqual([]);
});

test('takes over the upload of the version before, and removes copies without an upload', async () => {
  const w = world();
  w.texts.set('unfinished-upload', JSON.stringify({ id: 'id-old', name: 'old', size: 10, fingerprint: 'old' }));
  w.stored.set('id-old', 0);
  w.copies.set('id-old', video('old')).set('nobody', video('nobody'));
  expect(phases(await opened(w))).toEqual(['old done']);
  expect(w.texts.has('unfinished-upload')).toBe(false);
  expect(w.copies.size).toBe(0);
});

test('waits while another tab uploads', async () => {
  const w = world();
  let free = () => {};
  w.around.alone = (onBusy) => { onBusy(); return new Promise<void>(r => { free = r; }); };
  const queue = new UploadQueue(w.around);
  void queue.open();
  await queue.add([video('a')]);
  expect(queue.getState()).toEqual({ uploads: [], elsewhere: true });
  free();
  await settle();
  expect(queue.getState().elsewhere).toBe(false);
});

test('a new choice after everything is done starts a new list', async () => {
  const w = world();
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  await queue.add([video('b')]);
  await settle();
  expect(phases(queue)).toEqual(['b done']);
});

test('the line at the top', () => {
  const upload = { key: '', id: null, name: '', type: '', fingerprint: null, size: 100, sent: 0 };
  expect(summarize({ uploads: [] })).toBeNull();
  expect(summarize({ uploads: [{ ...upload, phase: 'sending', sent: 48 }] })).toEqual({ text: 'Uploading 48%', part: 0.48 });
  expect(summarize({ uploads: [{ ...upload, phase: 'done', sent: 100 }, { ...upload, phase: 'sending' }] })).toEqual({ text: 'Uploading 2 of 2', part: 0.5 });
  expect(summarize({ uploads: [{ ...upload, phase: 'failed' }] })?.text).toBe('Upload failed');
  expect(summarize({ uploads: [{ ...upload, phase: 'done', sent: 100 }] })).toBeNull();
});
