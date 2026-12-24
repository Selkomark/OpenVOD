import { storeIn } from './database';

/** Files in the browser, so that uploads and downloads go on by themselves after a refresh */
export interface KeptFiles {
  put(key: string, file: Blob): Promise<void>;
  /** Null when there is no such file, or when the browser has thrown its content away */
  get(key: string, size: number): Promise<Blob | null>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function keptIn(database: string): KeptFiles {
  const store = storeIn(database, 'files');
  return {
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
}
