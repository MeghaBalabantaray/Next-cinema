import { PendingMutation, PendingMutationSchema, WatchItem, WatchItemSchema, seedItems } from '../domain/watchlist';

const DB_NAME = 'watchlist-db';
const DB_VERSION = 1;
const ITEM_STORE = 'items';
const QUEUE_STORE = 'pendingMutations';

export class WatchlistDb {
  private dbPromise?: Promise<IDBDatabase>;

  async getItems(): Promise<WatchItem[]> {
    const items = await this.getAll<WatchItem>(ITEM_STORE);
    if (items.length > 0) return items.map((item) => WatchItemSchema.parse(item));
    await this.putItems(seedItems);
    return seedItems;
  }

  async putItems(items: WatchItem[]): Promise<void> {
    const db = await this.open();
    await txDone(db, ITEM_STORE, 'readwrite', (store) => {
      items.forEach((item) => store.put(WatchItemSchema.parse(item)));
    });
  }

  async putItem(item: WatchItem): Promise<void> {
    const db = await this.open();
    await txDone(db, ITEM_STORE, 'readwrite', (store) => {
      store.put(WatchItemSchema.parse(item));
    });
  }

  async getQueue(): Promise<PendingMutation[]> {
    const queued = await this.getAll<PendingMutation>(QUEUE_STORE);
    return queued.map((item) => PendingMutationSchema.parse(item));
  }

  async enqueue(mutation: PendingMutation): Promise<void> {
    const db = await this.open();
    await txDone(db, QUEUE_STORE, 'readwrite', (store) => {
      store.put(PendingMutationSchema.parse(mutation));
    });
  }

  async removeFromQueue(id: string): Promise<void> {
    const db = await this.open();
    await txDone(db, QUEUE_STORE, 'readwrite', (store) => {
      store.delete(id);
    });
  }

  async clear(): Promise<void> {
    const db = await this.open();
    await Promise.all([
      txDone(db, ITEM_STORE, 'readwrite', (store) => store.clear()),
      txDone(db, QUEUE_STORE, 'readwrite', (store) => store.clear())
    ]);
  }

  private async getAll<T>(storeName: string): Promise<T[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result as T[]);
      request.onerror = () => reject(request.error);
    });
  }

  private open(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(ITEM_STORE)) db.createObjectStore(ITEM_STORE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.dbPromise;
  }
}

function txDone(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    run(tx.objectStore(storeName));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
