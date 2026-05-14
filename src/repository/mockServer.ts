import { SyncEnvelopeSchema, WatchItem, mergeItems, seedItems } from '../domain/watchlist';
import { getServerSnapshot, isMockOnline, setFailNext, setServerSnapshot, shouldFailNext } from '../storage/localMeta';

const LATENCY_MS = 120;

export class MockServerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MockServerError';
  }
}

export class MockWatchlistServer {
  async pull(): Promise<WatchItem[]> {
    await delay(LATENCY_MS);
    this.assertReachable();
    return this.read();
  }

  async push(item: WatchItem): Promise<WatchItem[]> {
    await delay(LATENCY_MS);
    this.assertReachable();
    const current = this.read();
    const merged = mergeItems(current, [item]);
    this.write(merged);
    window.dispatchEvent(new StorageEvent('storage', { key: 'watchlist.mockServer' }));
    return merged;
  }

  reset(): void {
    this.write(seedItems);
  }

  private read(): WatchItem[] {
    const snapshot = getServerSnapshot();
    if (!snapshot) {
      this.write(seedItems);
      return seedItems;
    }
    return SyncEnvelopeSchema.parse(snapshot).items;
  }

  private write(items: WatchItem[]): void {
    setServerSnapshot(SyncEnvelopeSchema.parse({ items }));
  }

  private assertReachable(): void {
    if (!isMockOnline()) throw new MockServerError('Mock server is offline');
    if (shouldFailNext()) {
      setFailNext(false);
      throw new MockServerError('Injected sync failure');
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
