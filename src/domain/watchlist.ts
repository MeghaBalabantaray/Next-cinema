import { z } from 'zod';

export const VectorClockSchema = z.record(z.string(), z.number().int().nonnegative());

export const WatchItemSchema = z.object({
  id: z.string().min(1),
  symbol: z.string().min(1),
  name: z.string().min(1),
  inWatchlist: z.boolean(),
  vectorClock: VectorClockSchema,
  updatedAt: z.number().int().nonnegative(),
  updatedBy: z.string().min(1)
});

export const PendingMutationSchema = z.object({
  id: z.string().min(1),
  item: WatchItemSchema,
  attemptedAt: z.number().int().nonnegative(),
  retries: z.number().int().nonnegative()
});

export const SyncEnvelopeSchema = z.object({
  items: z.array(WatchItemSchema)
});

export type VectorClock = z.infer<typeof VectorClockSchema>;
export type WatchItem = z.infer<typeof WatchItemSchema>;
export type PendingMutation = z.infer<typeof PendingMutationSchema>;
export type SyncEnvelope = z.infer<typeof SyncEnvelopeSchema>;

export const seedItems: WatchItem[] = [
  itemSeed('aapl', 'AAPL', 'Apple Inc.'),
  itemSeed('msft', 'MSFT', 'Microsoft'),
  itemSeed('nvda', 'NVDA', 'NVIDIA'),
  itemSeed('tsla', 'TSLA', 'Tesla')
];

function itemSeed(id: string, symbol: string, name: string): WatchItem {
  return {
    id,
    symbol,
    name,
    inWatchlist: false,
    vectorClock: {},
    updatedAt: 0,
    updatedBy: 'seed'
  };
}

export function tick(clock: VectorClock, deviceId: string): VectorClock {
  return {
    ...clock,
    [deviceId]: (clock[deviceId] ?? 0) + 1
  };
}

export type ClockOrder = 'before' | 'after' | 'equal' | 'concurrent';

export function compareVectorClocks(a: VectorClock, b: VectorClock): ClockOrder {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let aGreater = false;
  let bGreater = false;

  keys.forEach((key) => {
    const left = a[key] ?? 0;
    const right = b[key] ?? 0;
    if (left > right) aGreater = true;
    if (right > left) bGreater = true;
  });

  if (aGreater && bGreater) return 'concurrent';
  if (aGreater) return 'after';
  if (bGreater) return 'before';
  return 'equal';
}

export function mergeItem(local: WatchItem, remote: WatchItem): WatchItem {
  const order = compareVectorClocks(local.vectorClock, remote.vectorClock);
  if (order === 'after' || order === 'equal') return local;
  if (order === 'before') return remote;

  if (remote.updatedAt > local.updatedAt) return remote;
  if (local.updatedAt > remote.updatedAt) return local;
  return remote.updatedBy.localeCompare(local.updatedBy) > 0 ? remote : local;
}

export function mergeItems(local: WatchItem[], remote: WatchItem[]): WatchItem[] {
  const byId = new Map<string, WatchItem>();
  local.forEach((item) => byId.set(item.id, item));
  remote.forEach((item) => {
    const existing = byId.get(item.id);
    byId.set(item.id, existing ? mergeItem(existing, item) : item);
  });
  return [...byId.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}
