/** The one unfinished upload that this browser remembers, so that it can go on after a refresh. */
export interface Unfinished {
  id: string;
  name: string;
  size: number;
  /** Tells whether a file that is chosen again is the same one. Its date is no help: iPhones hand out new copies. */
  fingerprint: string | null;
}

const KEY = 'unfinished-upload';
const EDGE = 1024 * 1024;

export function readUnfinished(): Unfinished | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}

export async function fingerprintOf(file: Blob): Promise<string | null> {
  if (!crypto.subtle) return null; // Not on plain http
  const edges = await new Blob([file.slice(0, EDGE), file.slice(-EDGE)]).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', edges))].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const isSameFile = async (file: File, upload: Unfinished) =>
  file.size === upload.size && (await fingerprintOf(file)) === upload.fingerprint;

/** Remembers the upload, and keeps a copy of the file if the browser has room for it */
export async function remember(upload: Unfinished, file: File) {
  try { localStorage.setItem(KEY, JSON.stringify(upload)); } catch { return; }
  try {
    await store('readwrite', s => { s.clear(); return s.put(file, upload.id); });
    if (readUnfinished()?.id !== upload.id) await forget(upload.id); // Finished or cancelled while copying
  } catch (err) {
    console.warn('No copy of the file for after a refresh:', err);
  }
}

export async function keptFile(upload: Unfinished): Promise<Blob | null> {
  try {
    const file = await store<Blob | undefined>('readonly', s => s.get(upload.id));
    if (file?.size !== upload.size) return null;
    await file.slice(0, 1).arrayBuffer(); // The browser may have thrown the content away
    return file;
  } catch { return null; }
}

export async function forget(id: string) {
  try { if (readUnfinished()?.id === id) localStorage.removeItem(KEY); } catch { /* no storage, nothing kept */ }
  await store('readwrite', s => s.delete(id)).catch(() => {});
}

function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('uploads', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('files', mode);
      let request: IDBRequest;
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      request = work(tx.objectStore('files'));
    };
  });
}
