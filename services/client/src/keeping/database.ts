/** One store in a database of its own, so that a change to one kind of files never touches another */
export const storeIn = (database: string, name: string) => <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<T> =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(name, mode);
      let request: IDBRequest;
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      request = work(tx.objectStore(name));
    };
  });
