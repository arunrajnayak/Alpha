import { stripSeriesSuffix } from '../symbol-utils';

/**
 * Shared threshold for considering a holding active in portfolio metrics.
 * Keeps dashboard holdings, live market cap totals, and historical snapshots aligned.
 */
export const ACTIVE_HOLDING_QTY_THRESHOLD = 0.01;

export interface SymbolMappingEdge {
  oldSymbol: string;
  newSymbol: string;
}

function normalizeSymbolKey(symbol: string): string {
  return symbol.toUpperCase().trim();
}

function addEdge(adj: Map<string, Set<string>>, a: string, b: string): void {
  if (!a || !b || a === b) return;
  let setA = adj.get(a);
  if (!setA) {
    setA = new Set();
    adj.set(a, setA);
  }
  setA.add(b);

  let setB = adj.get(b);
  if (!setB) {
    setB = new Set();
    adj.set(b, setB);
  }
  setB.add(a);
}

function buildMappingAdjacency(mappings: SymbolMappingEdge[]): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const m of mappings) {
    const oldU = normalizeSymbolKey(m.oldSymbol);
    const newU = normalizeSymbolKey(m.newSymbol);
    const oldS = stripSeriesSuffix(oldU);
    const newS = stripSeriesSuffix(newU);

    addEdge(adj, oldU, oldS);
    addEdge(adj, newU, newS);
    addEdge(adj, oldU, newU);
    addEdge(adj, oldS, newS);
  }
  return adj;
}

/**
 * Expands a symbol collection across multi-hop SymbolMapping chains and
 * series suffixes (-BE, -BZ, -SM, -ST) using BFS.
 */
export function expandSymbolsWithMappings(
  symbols: Iterable<string>,
  mappings: SymbolMappingEdge[]
): Set<string> {
  const adj = buildMappingAdjacency(mappings);
  const visited = new Set<string>();
  const queue: string[] = [];

  const enqueue = (key: string) => {
    if (!key || visited.has(key)) return;
    visited.add(key);
    queue.push(key);
  };

  for (const s of symbols) {
    const upper = normalizeSymbolKey(s);
    enqueue(upper);
    enqueue(stripSeriesSuffix(upper));
  }

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    const stripped = stripSeriesSuffix(current);
    enqueue(stripped);

    const neighbors = adj.get(current);
    if (neighbors) {
      for (const n of neighbors) enqueue(n);
    }
  }

  return visited;
}

/**
 * Propagates values in-place across multi-hop SymbolMapping chains and
 * series suffixes (-BE, -BZ, -SM, -ST) without overwriting existing keys.
 *
 * Call this separately on bhavcopy and AMFI maps so fresh bhavcopy data on a
 * renamed ticker always takes priority over stale AMFI data on an old ticker.
 */
export function propagateMapAcrossMappings<T>(
  map: Map<string, T>,
  mappings: SymbolMappingEdge[]
): void {
  const adj = buildMappingAdjacency(mappings);
  const queue: string[] = [];

  // Normalize existing keys to uppercase and include their series-stripped variant
  for (const [rawKey, value] of Array.from(map.entries())) {
    const upper = normalizeSymbolKey(rawKey);
    if (upper !== rawKey && !map.has(upper)) {
      map.set(upper, value);
    }
    const stripped = stripSeriesSuffix(upper);
    if (stripped && !map.has(stripped)) {
      map.set(stripped, value);
    }
    if (upper) queue.push(upper);
    if (stripped && stripped !== upper) queue.push(stripped);
  }

  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    const value = map.get(current);
    if (value === undefined) continue;

    const neighbors = adj.get(current);
    if (!neighbors) continue;

    for (const next of neighbors) {
      if (!map.has(next)) {
        map.set(next, value);
        queue.push(next);
      }
    }
  }
}

/**
 * Resolves a symbol's market cap (in ₹ Cr) with strict bhavcopy-over-AMFI priority.
 */
export function resolveMarketCapCr(
  symbol: string,
  bhavcopyMap: Map<string, number>,
  amfiMap: Map<string, number>
): number {
  const upper = normalizeSymbolKey(symbol);
  const stripped = stripSeriesSuffix(upper);
  const candidates = [
    bhavcopyMap.get(upper),
    bhavcopyMap.get(stripped),
    amfiMap.get(upper),
    amfiMap.get(stripped),
  ];
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return 0;
}
