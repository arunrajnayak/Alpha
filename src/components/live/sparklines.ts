// React Query caches by symbol. Combine rows mounted in the same frame into
// one HTTP request, without aborting other rows when one leaves the viewport.
type PendingRow = {
  symbol: string;
  signal: AbortSignal;
  resolve: (points: number[]) => void;
  reject: (reason: unknown) => void;
};

let queue: PendingRow[] = [];

async function flush() {
  const batch = queue;
  queue = [];
  const active = batch.filter(row => !row.signal.aborted);
  for (const row of batch) {
    if (row.signal.aborted) row.reject(row.signal.reason);
  }
  if (!active.length) return;
  const symbols = [...new Set(active.map(row => row.symbol))].sort().join(',');
  try {
    const response = await fetch(`/api/live/sparklines?symbols=${encodeURIComponent(symbols)}`);
    if (!response.ok) throw new Error('Could not load intraday sparklines');
    const { sparklines } = await response.json();
    for (const row of active) {
      const points = sparklines?.[row.symbol];
      if (Array.isArray(points) && points.length) row.resolve(points);
      else row.reject(new Error('No candles for ' + row.symbol));
    }
  } catch (error) {
    for (const row of active) row.reject(error);
  }
}

export function loadSparkline(symbol: string, signal: AbortSignal) {
  return new Promise<number[]>((resolve, reject) => {
    if (!queue.length) setTimeout(flush, 32);
    queue.push({ symbol: symbol.toUpperCase(), signal, resolve, reject });
  });
}
