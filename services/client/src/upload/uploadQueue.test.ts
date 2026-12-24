import { expect, test } from 'vitest';
import { RequestError, UnreadableFile } from './runUpload';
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

test('shows how far it was before anything has answered', async () => {
  const w = world();
  w.texts.set('uploads', JSON.stringify([{ key: 'k', id: 'id-a', name: 'a', size: 10, type: 'video/mp4', fingerprint: 'a', stored: 6 }]));
  w.stored.set('id-a', 7);
  w.copies.set('k', video('a'));
  w.gate = never();
  const queue = new UploadQueue(w.around);
  expect(queue.getState().uploads[0]).toMatchObject({ phase: 'next', sent: 6 });
  await queue.open();
  await settle();
  // The API had a little more than the browser knew
  expect(queue.getState().uploads[0]).toMatchObject({ phase: 'sending', sent: 7, stored: 7 });
  expect(JSON.parse(w.texts.get('uploads')!)[0].stored).toBe(7);
});

test('never joins another file to an upload, and starts over only when asked', async () => {
  const w = world();
  w.texts.set('uploads', JSON.stringify([{ key: 'k', id: 'id-a', name: 'a', size: 10, type: 'video/mp4', fingerprint: 'a', stored: 6 }]));
  w.stored.set('id-a', 6);
  const queue = await opened(w);
  await queue.continueWith('k', video('a', 12));
  await settle();
  expect(queue.getState().uploads[0]).toMatchObject({ phase: 'needs-file', sent: 6, other: { size: 12 } });
  expect(w.stored.get('id-a')).toBe(6);
  expect(w.created).toEqual([]);
  await queue.startOver('k');
  await settle();
  expect(w.cancelled).toEqual(['id-a']);
  expect(queue.getState().uploads).toMatchObject([{ phase: 'done', size: 12 }]);
});

test('says when a refresh would need the file again', async () => {
  const w = world();
  w.gate = never();
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(queue.getState().uploads[0]!.unsafe).toBeFalsy();
  w.noRoom = true;
  await queue.add([video('b')]);
  await settle();
  expect(queue.getState().uploads.map(u => !!u.unsafe)).toEqual([false, true]);
});

test('asks for a file that the phone has removed, without waiting for the network', async () => {
  const w = world();
  w.around.transport.send = async () => { throw new UnreadableFile(); };
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(phases(queue)).toEqual(['a needs-file']);
});

test('goes on from the copy when the phone has removed the file, and never throws the copy away', async () => {
  const w = world();
  w.gate = never();
  const { send } = w.around.transport;
  let broken = 1;
  const queue = await opened(w);
  w.around.transport.send = async (...of) => { await new Promise(r => setTimeout(r, 5)); if (broken-- > 0) throw new UnreadableFile(); return send(...of); };
  await queue.add([video('a')]);
  await settle();
  expect(phases(queue)).toEqual(['a sending']);
  expect(w.copies.size).toBe(1);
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
  expect((await opened(w)).getState().uploads).toHaveLength(1);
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
  void queue.add([video('a')]);
  await settle();
  expect(queue.getState()).toEqual({ uploads: [], elsewhere: true });
  free();
  await settle();
  // Nothing that was chosen too early is lost
  expect(queue.getState().elsewhere).toBe(false);
  expect(phases(queue)).toEqual(['a done']);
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
  const upload = { key: '', id: null, name: '', type: '', fingerprint: null, size: 100, sent: 0, stored: 0 };
  expect(summarize({ uploads: [] })).toBeNull();
  expect(summarize({ uploads: [{ ...upload, phase: 'sending', sent: 48 }] })).toEqual({ text: 'Uploading 48%', part: 0.48 });
  expect(summarize({ uploads: [{ ...upload, phase: 'done', sent: 100 }, { ...upload, phase: 'sending' }] })).toEqual({ text: 'Uploading 2 of 2', part: 0.5 });
  expect(summarize({ uploads: [{ ...upload, phase: 'failed' }] })?.text).toBe('Upload failed');
  expect(summarize({ uploads: [{ ...upload, phase: 'done', sent: 100 }] })).toBeNull();
});
