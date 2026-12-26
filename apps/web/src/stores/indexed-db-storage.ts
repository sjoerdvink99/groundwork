import type { PersistStorage, StorageValue } from "zustand/middleware";

const DATABASE = "groundwork";
const OBJECT_STORE = "state";
const WRITE_DELAY_MS = 400;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(OBJECT_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transact<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, mode);
    const request = run(transaction.objectStore(OBJECT_STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function indexedDbStorage<S>(onFailure: () => void): PersistStorage<S> {
  let database: IDBDatabase | null = null;
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function flush() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (!database || !pending) return;
    const { name, value } = pending;
    pending = null;
    try {
      await transact(database, "readwrite", (store) => store.put(value, name));
    } catch {
      onFailure();
    }
  }

  async function adoptLocalStorage(name: string, db: IDBDatabase) {
    const raw = window.localStorage.getItem(name);
    if (!raw) return null;
    const value = JSON.parse(raw) as StorageValue<S>;
    await transact(db, "readwrite", (store) => store.put(value, name));
    window.localStorage.removeItem(name);
    return value;
  }

  if (typeof document !== "undefined") {
    window.addEventListener("pagehide", () => void flush());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flush();
    });
  }

  return {
    async getItem(name) {
      try {
        const opened = await openDatabase();
        const stored = await transact<StorageValue<S> | undefined>(opened, "readonly", (store) =>
          store.get(name),
        );
        const value = stored ?? (await adoptLocalStorage(name, opened));
        database = opened;
        return value;
      } catch {
        onFailure();
        return null;
      }
    },
    setItem(name, value) {
      pending = { name, value };
      timer ??= setTimeout(() => void flush(), WRITE_DELAY_MS);
    },
    async removeItem(name) {
      if (database) await transact(database, "readwrite", (store) => store.delete(name));
    },
  };
}
