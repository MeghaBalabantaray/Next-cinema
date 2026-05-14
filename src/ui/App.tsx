import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { setFailNext } from '../storage/localMeta';
import { WatchlistRepository, WatchlistState } from '../repository/watchlistRepository';
import { WatchItem } from '../domain/watchlist';

export function App() {
  const repository = useMemo(() => new WatchlistRepository(), []);
  const [state, setState] = useState<WatchlistState>({
    items: [],
    queued: 0,
    online: true,
    syncing: false,
    status: 'Starting...'
  });
  const [lastUndo, setLastUndo] = useState<WatchItem | null>(null);
  const [liveMessage, setLiveMessage] = useState('Starting...');

  useEffect(() => {
    const unsubscribe = repository.subscribe(setState);
    void repository.init();
    return unsubscribe;
  }, [repository]);

  async function toggle(item: WatchItem) {
    setLastUndo(item);
    setLiveMessage(item.inWatchlist ? `Removed from watchlist: ${item.symbol}` : `Added to watchlist: ${item.symbol}`);
    await repository.toggle(item.id);
  }

  async function undo() {
    if (!lastUndo) return;
    await repository.undo(lastUndo.id);
    setLastUndo(null);
  }

  return (
    <main className="app-shell">
      <section className="workspace" aria-label="Watchlist sync demo">
        <header className="topbar">
          <div>
            <p className="eyebrow">Offline-first repository</p>
            <h1>Watchlist Sync Lab</h1>
          </div>
          <div className="status-cluster">
            <span className={state.online ? 'pill good' : 'pill warn'} data-testid="online-state">
              {state.online ? 'Online' : 'Offline'}
            </span>
            <span className="pill" data-testid="queue-count">{state.queued} queued</span>
          </div>
        </header>

        <div className="control-strip" aria-label="Sync controls">
          <button onClick={() => repository.setOnline(!state.online)} data-testid="online-toggle">
            {state.online ? 'Go offline' : 'Go online'}
          </button>
          <button
            onClick={() => {
              setFailNext(true);
              setLiveMessage('Next sync will fail');
            }}
            data-testid="fail-next"
          >
            Fail next sync
          </button>
          <button onClick={() => repository.sync()} data-testid="sync-now">Sync now</button>
          <button onClick={() => repository.reset()} data-testid="reset">Reset</button>
        </div>

        <div className="watch-grid" data-testid="watch-grid">
          {state.items.map((item) => (
            <WatchCard key={item.id} item={item} onToggle={() => toggle(item)} />
          ))}
        </div>

        <AnimatePresence>
          {lastUndo && (
            <motion.div
              className="undo-toast"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              role="status"
            >
              <span>{lastUndo.inWatchlist ? 'Removed' : 'Added'} {lastUndo.symbol}</span>
              <button onClick={undo} data-testid="undo">Undo</button>
            </motion.div>
          )}
        </AnimatePresence>

        <p className="sr-only" aria-live="polite" data-testid="aria-status">
          {state.status.startsWith('Rolled back') ? state.status : liveMessage}
        </p>
        <footer className="sync-footer">
          <span data-testid="sync-status">{state.status}</span>
          {state.lastError && <span className="error" data-testid="sync-error">{state.lastError}</span>}
        </footer>
      </section>
    </main>
  );
}

function WatchCard({ item, onToggle }: { item: WatchItem; onToggle: () => void }) {
  return (
    <article className="watch-card" data-testid={`item-${item.id}`}>
      <div>
        <h2>{item.symbol}</h2>
        <p>{item.name}</p>
      </div>
      <motion.button
        className={item.inWatchlist ? 'watch-toggle active' : 'watch-toggle'}
        onClick={onToggle}
        whileTap={{ scale: 0.92 }}
        animate={{
          scale: item.inWatchlist ? [1, 1.08, 1] : 1,
          boxShadow: item.inWatchlist ? '0 12px 30px rgba(34, 197, 94, 0.22)' : '0 8px 20px rgba(15, 23, 42, 0.08)'
        }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        aria-pressed={item.inWatchlist}
        aria-label={`${item.inWatchlist ? 'Remove from' : 'Add to'} watchlist: ${item.symbol}`}
        data-testid={`toggle-${item.id}`}
      >
        <motion.span
          aria-hidden="true"
          animate={{ rotate: item.inWatchlist ? 45 : 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 22 }}
        >
          +
        </motion.span>
        <span>{item.inWatchlist ? 'Watching' : 'Add'}</span>
      </motion.button>
    </article>
  );
}
