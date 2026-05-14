import { mergeItems, PendingMutation, tick, WatchItem, WatchItemSchema } from '../domain/watchlist';
import { WatchlistDb } from '../storage/idb';
import { getDeviceId, isMockOnline, resetLocalMeta, setMockOnline } from '../storage/localMeta';
import { MockServerError, MockWatchlistServer } from './mockServer';

type Listener = (state: WatchlistState) => void;

export type WatchlistState = {
  items: WatchItem[];
  queued: number;
  online: boolean;
  syncing: boolean;
  status: string;
  lastError?: string;
};

type BroadcastMessage =
  | { type: 'STATE_CHANGED'; sourceId: string }
  | { type: 'SYNC_NOW'; sourceId: string };

const CHANNEL = 'watchlist-sync';

export class WatchlistRepository {
  private db = new WatchlistDb();
  private server = new MockWatchlistServer();
  private listeners = new Set<Listener>();
  private channel = new BroadcastChannel(CHANNEL);
  private sourceId = crypto.randomUUID();
  private state: WatchlistState = {
    items: [],
    queued: 0,
    online: isMockOnline(),
    syncing: false,
    status: 'Ready'
  };

  constructor(private deviceId = getDeviceId()) {
    this.channel.onmessage = (event: MessageEvent<BroadcastMessage>) => {
      if (event.data.sourceId === this.sourceId) return;
      if (event.data.type === 'STATE_CHANGED') void this.refreshFromCache('Updated from another tab');
      if (event.data.type === 'SYNC_NOW') void this.sync();
    };

    window.addEventListener('storage', () => void this.sync());
    navigator.serviceWorker?.addEventListener('message', (event) => {
      if (event.data?.type === 'WATCHLIST_SYNC_REQUESTED') void this.sync();
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  async init(): Promise<void> {
    const items = await this.db.getItems();
    const queued = (await this.db.getQueue()).length;
    this.setState({ items, queued, online: isMockOnline(), status: queued ? `${queued} change queued` : 'Ready' });
    await this.sync();
  }

  async toggle(id: string): Promise<void> {
    const current = this.state.items.find((item) => item.id === id);
    if (!current) return;

    const optimistic = WatchItemSchema.parse({
      ...current,
      inWatchlist: !current.inWatchlist,
      vectorClock: tick(current.vectorClock, this.deviceId),
      updatedAt: Date.now(),
      updatedBy: this.deviceId
    });

    const previousItems = this.state.items;
    const optimisticItems = mergeItems(previousItems.filter((item) => item.id !== id), [optimistic]);
    await this.db.putItem(optimistic);
    const mutation: PendingMutation = {
      id: `${optimistic.id}:${optimistic.updatedBy}:${optimistic.vectorClock[this.deviceId]}`,
      item: optimistic,
      attemptedAt: Date.now(),
      retries: 0
    };
    await this.db.enqueue(mutation);
    this.setState({ items: optimisticItems, queued: this.state.queued + 1, status: optimistic.inWatchlist ? 'Added to watchlist' : 'Removed from watchlist' });
    this.broadcast('STATE_CHANGED');
    await this.sync(previousItems);
  }

  async undo(id: string): Promise<void> {
    await this.toggle(id);
  }

  async sync(rollbackItems?: WatchItem[]): Promise<void> {
    if (this.state.syncing) return;
    this.setState({ syncing: true, online: isMockOnline(), status: 'Syncing...' });

    try {
      const queue = await this.db.getQueue();
      let remoteItems = await this.server.pull();

      for (const queued of queue) {
        remoteItems = await this.server.push(queued.item);
        await this.db.removeFromQueue(queued.id);
      }

      const local = await this.db.getItems();
      const merged = mergeItems(local, remoteItems);
      await this.db.putItems(merged);
      const remaining = (await this.db.getQueue()).length;
      this.setState({
        items: merged,
        queued: remaining,
        online: true,
        syncing: false,
        status: remaining ? `${remaining} change queued` : 'Synced',
        lastError: undefined
      });
      this.broadcast('STATE_CHANGED');
    } catch (error) {
      const message = error instanceof MockServerError ? error.message : 'Sync failed';
      const queue = await this.db.getQueue();
      if (rollbackItems && isMockOnline()) {
        await Promise.all(queue.map((queued) => this.db.removeFromQueue(queued.id)));
        await this.db.putItems(rollbackItems);
        this.setState({ items: rollbackItems, queued: 0, online: isMockOnline(), syncing: false, status: 'Rolled back after failed sync', lastError: message });
      } else {
        const queued = queue.length;
        this.setState({ queued, online: isMockOnline(), syncing: false, status: `${queued} change queued offline`, lastError: message });
        await this.registerBackgroundSync();
      }
    }
  }

  async setOnline(value: boolean): Promise<void> {
    setMockOnline(value);
    this.setState({ online: value, status: value ? 'Back online' : 'Offline mode' });
    this.broadcast('SYNC_NOW');
    if (value) await this.sync();
  }

  async reset(): Promise<void> {
    resetLocalMeta();
    this.server.reset();
    await this.db.clear();
    const items = await this.db.getItems();
    this.setState({ items, queued: 0, online: true, syncing: false, status: 'Reset complete', lastError: undefined });
    this.broadcast('STATE_CHANGED');
  }

  private async refreshFromCache(status: string): Promise<void> {
    const items = await this.db.getItems();
    const queued = (await this.db.getQueue()).length;
    this.setState({ items, queued, online: isMockOnline(), status });
  }

  private async registerBackgroundSync(): Promise<void> {
    const registration = await navigator.serviceWorker?.ready.catch(() => undefined);
    const sync = registration && 'sync' in registration ? (registration as ServiceWorkerRegistration & { sync: { register: (tag: string) => Promise<void> } }).sync : undefined;
    if (sync) await sync.register('watchlist-sync').catch(() => undefined);
    navigator.serviceWorker?.controller?.postMessage({ type: 'WATCHLIST_SYNC_NOW' });
  }

  private broadcast(type: BroadcastMessage['type']): void {
    this.channel.postMessage({ type, sourceId: this.sourceId });
  }

  private setState(patch: Partial<WatchlistState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
  }
}
