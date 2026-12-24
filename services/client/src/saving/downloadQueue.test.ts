import { expect, test } from 'vitest';
import { RequestError } from '../upload/runUpload';
import { DownloadQueue, PIECE, type Surroundings } from './downloadQueue';
import { Changed, Gone, SignedOut } from './loadPiece';
import { summarizeDownloads } from './summarize';

const SIZE = PIECE * 2 + 5;

/** A browser and an API that outlive the queue, as they do when a page is refreshed */
function world() {
  const pieces = new Map<string, Blob>();
  const texts = new Map<string, string>();
  const w = {
    pieces, texts,
    /** "video piece" for each piece that was loaded */
    loaded: [] as string[],
    shared: [] as File[][],
    waits: 0,
    noRoom: false,
    room: null as number | null,
    version: '"1"',
    size: SIZE,
    /** Runs before each piece. Can throw, or wait. */
    before: async (_id: string, _piece: number): Promise<void> => {},
    around: {} as Surroundings,
  };
  w.around = {
    load: async (id, from, length, { signal, onBytes }) => {
      const of = { etag: w.version, size: w.size };
      if (length > 1) await w.before(id, from / PIECE);
      signal.throwIfAborted();
      if (from >= of.size) throw new Changed();
      const bytes = new Blob([new Uint8Array(Math.min(length, of.size - from)).fill(from / PIECE + 1)]);
      if (length > 1) { w.loaded.push(`${id} ${from / PIECE}`); onBytes?.(bytes.size); }
      return { bytes, ...of };
    },
    kept: {
      put: async (key, file) => { if (w.noRoom) throw new Error('QuotaExceededError'); pieces.set(key, file); },
      get: async (key, size) => { const piece = pieces.get(key); return piece?.size === size ? piece : null; },
      remove: async (key) => { pieces.delete(key); },
      keys: async () => [...pieces.keys()],
    },
    storage: { getItem: key => texts.get(key) ?? null, setItem: (key, text) => { texts.set(key, text); } },
    room: async () => w.room,
    persist: async () => {},
    share: async files => { w.shared.push(files); },
    wait: async () => { w.waits++; },
    alone: async () => {},
  };
  return w;
}
type World = ReturnType<typeof world>;

const settle = () => new Promise(r => setTimeout(r, 30));
const never = () => new Promise<void>(() => {});
const video = (id: string) => ({ id, title: `Video ${id}` });
const only = (queue: DownloadQueue) => queue.getState().saves[0]!;

async function opened(w: World) {
  const queue = new DownloadQueue(w.around);
  await queue.open();
  await settle();
  return queue;
}

/** The page is closed while the piece with this number is loading */
async function closedAt(w: World, piece: number, ids = ['a']) {
  w.before = async (_, at) => { if (at === piece) await never(); };
  const queue = await opened(w);
  await queue.add(ids.map(video));
  await settle();
  queue.close();
  w.before = async () => {};
}

test('loads everything, waits for the tap, and removes the pieces once the phone has the video', async () => {
  const w = world();
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(only(queue)).toMatchObject({ phase: 'ready', loaded: SIZE });
  expect(w.pieces.size).toBe(3);
  await queue.share(only(queue).key);
  expect(w.shared[0]!.map(f => [f.name, f.size, f.type])).toEqual([['Video a.mp4', SIZE, 'video/mp4']]);
  const bytes = new Uint8Array(await w.shared[0]![0]!.arrayBuffer());
  expect([bytes[0], bytes[PIECE], bytes[PIECE * 2]]).toEqual([1, 2, 3]);
  expect(queue.getState().saves).toEqual([]);
  expect(w.pieces.size).toBe(0);
});

test('goes on by itself after a reload, with only the missing pieces', async () => {
  const w = world();
  await closedAt(w, 2);
  expect(w.loaded).toEqual(['a 0', 'a 1']);
  // Before anything has answered it already shows how far it was
  expect(only(new DownloadQueue(w.around))).toMatchObject({ phase: 'next', loaded: PIECE * 2 });
  const queue = await opened(w);
  expect(only(queue).phase).toBe('ready');
  expect(w.loaded).toEqual(['a 0', 'a 1', 'a 2']);
});

test('is still ready after a reload, without the network', async () => {
  const w = world();
  await (await opened(w)).add([video('a')]);
  await settle();
  w.around.load = async () => { throw new RequestError(0); };
  const queue = await opened(w);
  expect(only(queue).phase).toBe('ready');
  await queue.share(only(queue).key);
  expect(w.shared[0]![0]!.size).toBe(SIZE);
});

test('keeps the pieces when the visitor closes the share sheet, or the phone refuses', async () => {
  const w = world();
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  w.around.share = async () => { throw new DOMException('', 'AbortError'); };
  await queue.share(only(queue).key);
  w.around.share = async () => { throw new DOMException('', 'NotAllowedError'); };
  await expect(queue.share(only(queue).key)).rejects.toThrow('could not take');
  expect(only(queue).phase).toBe('ready');
  expect(w.pieces.size).toBe(3);
});

test('starts over when the video was changed meanwhile', async () => {
  const w = world();
  await closedAt(w, 1);
  w.version = '"2"';
  w.size = PIECE + 1;
  const queue = await opened(w);
  expect(only(queue)).toMatchObject({ phase: 'ready', startedOver: true, loaded: PIECE + 1 });
  expect([...w.pieces.keys()].every(name => name.includes('"2"'))).toBe(true);
  expect(w.pieces.size).toBe(2);
});

test('gives up on a video that changes all the time', async () => {
  const w = world();
  let n = 0;
  w.before = async () => { w.version = `"${++n}"`; };
  const load = w.around.load;
  w.around.load = async (...of) => { const answer = await load(...of); return { ...answer, etag: w.version }; };
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(only(queue)).toMatchObject({ phase: 'failed', error: 'The video is being changed. Please try again later.' });
});

test('keeps the pieces when a sign-in page answers, and goes on when the visitor is back', async () => {
  const w = world();
  w.before = async (_, at) => { if (at === 1) throw new SignedOut(); };
  const queue = await opened(w);
  await queue.add([video('a')]);
  await queue.add([video('b')]);
  await settle();
  expect(queue.getState().saves.map(s => s.phase)).toEqual(['signed-out', 'next']);
  expect(w.pieces.size).toBe(1);
  w.before = async () => {};
  queue.wake();
  await settle();
  expect(queue.getState().saves.map(s => s.phase)).toEqual(['ready', 'ready']);
  expect(w.loaded).toEqual(['a 0', 'a 1', 'a 2', 'b 0', 'b 1', 'b 2']);
});

test('tries again for as long as the connection is lost', async () => {
  const w = world();
  let failures = 12;
  w.before = async () => { if (failures-- > 0) throw new RequestError(0); };
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(w.waits).toBe(12);
  expect(only(queue).phase).toBe('ready');
});

test('several videos arrive as one share, without one that was deleted', async () => {
  const w = world();
  const load = w.around.load;
  w.around.load = async (id, ...rest) => { if (id === 'b') throw new Gone(); return load(id, ...rest); };
  const queue = await opened(w);
  await queue.add([video('a'), video('b'), video('c')]);
  await settle();
  expect(only(queue)).toMatchObject({ phase: 'ready', gone: ['Video b'] });
  await queue.share(only(queue).key);
  expect(w.shared.map(files => files.map(f => f.name))).toEqual([['Video a.mp4', 'Video c.mp4']]);
});

test('says that a video is gone and removes its pieces', async () => {
  const w = world();
  await closedAt(w, 2);
  w.before = async () => { throw new Gone(); };
  const queue = await opened(w);
  expect(only(queue)).toMatchObject({ phase: 'failed', error: 'This video no longer exists.' });
  expect(queue.canRetry(only(queue))).toBe(false);
  expect(w.pieces.size).toBe(0);
});

test('loads only those pieces again that the browser has thrown away', async () => {
  const w = world();
  await (await opened(w)).add([video('a')]);
  await settle();
  const [, second] = [...w.pieces.keys()];
  w.pieces.delete(second!);
  w.loaded = [];
  expect(only(await opened(w)).phase).toBe('ready');
  expect(w.loaded).toEqual(['a 1']);
  // The name is there, but not the content
  w.pieces.set(second!, new Blob([]));
  w.loaded = [];
  expect(only(await opened(w)).phase).toBe('ready');
  expect(w.loaded).toEqual(['a 1']);
});

test('goes on in memory when the browser refuses to keep the pieces, and says so', async () => {
  const w = world();
  w.noRoom = true;
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(only(queue)).toMatchObject({ phase: 'ready', unsafe: true });
  await queue.share(only(queue).key);
  expect(w.shared[0]![0]!.size).toBe(SIZE);
});

test('says before it starts when there is not enough room, and goes on after a retry', async () => {
  const w = world();
  w.room = SIZE - 1;
  const queue = await opened(w);
  await queue.add([video('a')]);
  await settle();
  expect(only(queue)).toMatchObject({ phase: 'failed' });
  expect(only(queue).error).toContain('not enough room: 17 MB');
  expect(w.loaded).toEqual([]);
  // Remembered as failed: it does not start by itself after a reload
  expect(only(await opened(w)).phase).toBe('failed');
  w.room = SIZE;
  queue.retry(only(queue).key);
  await settle();
  expect(only(queue).phase).toBe('ready');
});

test('cancelling removes the pieces and takes the next one', async () => {
  const w = world();
  w.before = async (id, at) => { if (id === 'a' && at === 1) await never(); };
  const queue = await opened(w);
  await queue.add([video('a')]);
  await queue.add([video('b')]);
  await settle();
  await queue.remove(only(queue).key);
  await settle();
  expect(queue.getState().saves.map(s => [s.videos[0]!.id, s.phase])).toEqual([['b', 'ready']]);
  expect([...w.pieces.keys()].every(name => name.includes('/b/'))).toBe(true);
});

test('takes the same videos once', async () => {
  const w = world();
  const queue = await opened(w);
  await queue.add([video('a'), video('b')]);
  await queue.add([video('b'), video('a')]);
  expect(queue.getState().saves).toHaveLength(1);
});

test('removes pieces that nobody needs any more', async () => {
  const w = world();
  w.pieces.set('old/a/"1"/0', new Blob(['x']));
  await opened(w);
  expect(w.pieces.size).toBe(0);
});

test('waits while another tab loads, and then goes on where that one stopped', async () => {
  const w = world();
  let free = () => {};
  w.around.alone = (onBusy) => { onBusy(); return new Promise<void>(r => { free = r; }); };
  const second = new DownloadQueue(w.around);
  void second.open();
  await settle();
  expect(second.getState().elsewhere).toBe(true);
  w.around.alone = async () => {};
  await closedAt(w, 2);
  expect(w.loaded).toEqual(['a 0', 'a 1']);
  free();
  await settle();
  expect(second.getState().elsewhere).toBe(false);
  expect(only(second).phase).toBe('ready');
  expect(w.loaded).toEqual(['a 0', 'a 1', 'a 2']);
});

test('the line on every page', () => {
  const save = { key: '', videos: [{ id: 'a', title: 'A', size: 100, etag: '', kept: 0 }], gone: [], loaded: 43 };
  const line = (...phases: ('next' | 'loading' | 'waiting' | 'signed-out' | 'ready' | 'failed')[]) => summarizeDownloads({ saves: phases.map(phase => ({ ...save, phase })), elsewhere: false });
  expect(line()).toBeNull();
  expect(line('loading')).toEqual({ text: 'Saving 43%', part: 0.43 });
  expect(line('waiting')).toEqual({ text: 'Saving waits for the network', part: 0.43 });
  expect(line('loading', 'ready')).toEqual({ text: 'Ready to save to Photos', part: 1 });
  expect(line('ready', 'signed-out')?.text).toBe('Sign in again to go on saving');
  expect(line('failed')?.text).toBe('Saving failed');
  expect(summarizeDownloads({ saves: [{ ...save, phase: 'loading' }], elsewhere: true })).toBeNull();
});
