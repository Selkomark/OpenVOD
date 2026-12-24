/** Copies of files in the browser, so that uploads go on by themselves after a refresh */
export interface KeptFiles {
  put(key: string, file: Blob): Promise<void>;
  /** Null when there is no copy, or when the browser has thrown its content away */
  get(key: string, size: number): Promise<Blob | null>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export const keptFiles: KeptFiles = {
  put: async (key, file) => { await store('readwrite', s => s.put(file, key)); },
  async get(key, size) {
    try {
      const file = await store<Blob | undefined>('readonly', s => s.get(key));
      if (file?.size !== size) return null;
      await file.slice(0, 1).arrayBuffer();
      return file;
    } catch { return null; }
  },
  remove: async (key) => { await store('readwrite', s => s.delete(key)).catch(() => {}); },
  keys: async () => (await store<IDBValidKey[]>('readonly', s => s.getAllKeys()).catch(() => [])).map(String),
};

const EDGE = 1024 * 1024;

/** Tells whether a file that is chosen again is the same one. Its date is no help: iPhones hand out new copies. */
export async function fingerprintOf(file: Blob): Promise<string | null> {
  if (!crypto.subtle) return null; // Not on plain http
  const edges = await new Blob([file.slice(0, EDGE), file.slice(-EDGE)]).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', edges))].map(b => b.toString(16).padStart(2, '0')).join('');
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
