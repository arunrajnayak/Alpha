import 'server-only';

import { unstable_cache } from 'next/cache';
import { getAccessToken } from './auth';
import { logger } from '@/lib/logger';

const fundamentalsLogger = logger.scope('UpstoxFundamentals');

const FUNDAMENTALS_BASE = 'https://api.upstox.com/v2/fundamentals';
const CACHE_TTL_PROFILE_SEC = 24 * 60 * 60; // 24 hours
const CACHE_TTL_RATIOS_SEC = 6 * 60 * 60;   // 6 hours
const CACHE_TTL_STATEMENTS_SEC = 12 * 60 * 60; // 12 hours

// ── Types ──

export interface CompanyProfileData {
  description?: string;
  sector?: string;
  industry?: string;
  sector_market_cap_inr?: string | number;
  sector_market_cap_usd?: string | number;
  market_cap_inr?: string | number;
  [key: string]: unknown;
}

export interface KeyRatioItem {
  name: string;
  company_value: string;
  sector_value: string;
}

export type StatementType = 'consolidated' | 'standalone';
export type StatementPeriod = 'yearly' | 'quarterly';

export interface FinancialStatementPeriod {
  period?: string;
  year?: string;
  quarter?: string;
  date?: string;
  [key: string]: unknown;
}

export interface FinancialStatementData {
  raw: unknown;
  periods: string[];
  rows: Array<{
    category: string;
    label: string;
    values: Array<number | string | null>;
    changes: Array<number | string | null>;
  }>;
  fullStatement?: unknown;
}

export interface ShareHoldingPeriod {
  period: string;
  promoters?: number;
  fii?: number;
  dii?: number;
  mutualFunds?: number;
  public?: number;
  others?: number;
  raw?: Record<string, unknown>;
}

export interface CompetitorItem {
  symbol?: string;
  name?: string;
  isin?: string;
  instrument_key?: string;
  description?: string;
  sector?: string;
  market_cap?: number | string;
  [key: string]: unknown;
}

// ── Helpers ──

/**
 * Extract ISIN (e.g. INE002A01018) from an Upstox instrument key (e.g. NSE_EQ|INE002A01018).
 */
export function extractIsinFromInstrumentKey(instrumentKey?: string | null): string | null {
  if (!instrumentKey) return null;
  const parts = instrumentKey.split(/[|:]/);
  const candidate = parts[parts.length - 1]?.trim().toUpperCase();
  if (candidate && /^IN[A-Z0-9]{10}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

async function fetchFundamentalsJSON<T>(path: string, timeoutMs = 8000): Promise<T> {
  const token = await getAccessToken();
  const url = `${FUNDAMENTALS_BASE}${path}`;
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Upstox Fundamentals HTTP ${resp.status} for ${path}: ${errText.slice(0, 160)}`);
  }

  const json = await resp.json();
  if (json?.status === 'error') {
    throw new Error(`Upstox Fundamentals API error for ${path}: ${JSON.stringify(json.errors ?? json).slice(0, 160)}`);
  }

  return (json?.data ?? json) as T;
}

/**
 * Parse loosely-typed Upstox statement payloads into chart/table friendly rows.
 * Handles both array-of-objects and grouped-category shapes gracefully.
 */
function normalizeStatementData(raw: unknown): FinancialStatementData {
  if (!raw || typeof raw !== 'object') {
    return { raw, periods: [], rows: [] };
  }

  const record = raw as Record<string, unknown>;
  const periods: string[] = [];
  const periodSet = new Set<string>();
  const rowsMap = new Map<string, FinancialStatementData['rows'][number]>();

  const toNumOrNull = (val: unknown): number | string | null => {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string') {
      const cleaned = val.replace(/[₹,%]/g, '').replace(/,/g, '').trim();
      const parsed = Number(cleaned);
      return cleaned !== '' && Number.isFinite(parsed) ? parsed : val;
    }
    return null;
  };

  // Shape A: { revenue: [{ period, value, change }], operating_profit: [...], ... }
  // Shape B: { summary: [...], full_statement: ... }
  const sourceObj = (
    record.summary && typeof record.summary === 'object' && !Array.isArray(record.summary)
      ? (record.summary as Record<string, unknown>)
      : record
  );

  for (const [key, val] of Object.entries(sourceObj)) {
    if (key === 'full_statement' || key === 'currency' || key === 'unit') continue;
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object' && val[0] !== null) {
      const items = val as Array<Record<string, unknown>>;
      const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      const values: Array<number | string | null> = [];
      const changes: Array<number | string | null> = [];

      for (const item of items) {
        const p = String(item.period ?? item.date ?? item.year ?? item.quarter ?? item.label ?? '');
        if (p && !periodSet.has(p)) {
          periodSet.add(p);
          periods.push(p);
        }
        values.push(toNumOrNull(item.value ?? item.amount ?? item.total ?? item.val));
        changes.push(toNumOrNull(item.change ?? item.pct_change ?? item.yoy_change ?? item.qoq_change));
      }

      rowsMap.set(key, { category: key, label, values, changes });
    }
  }

  // Shape C: top-level array of period objects [{ period: "FY24", revenue: 100, net_profit: 20 }]
  if (rowsMap.size === 0 && Array.isArray(raw)) {
    const items = raw as Array<Record<string, unknown>>;
    const fieldKeys = new Set<string>();
    for (const item of items) {
      const p = String(item.period ?? item.date ?? item.year ?? item.quarter ?? '');
      if (p) periods.push(p);
      for (const k of Object.keys(item)) {
        if (!['period', 'date', 'year', 'quarter', 'label', 'type'].includes(k)) {
          fieldKeys.add(k);
        }
      }
    }
    for (const k of fieldKeys) {
      rowsMap.set(k, {
        category: k,
        label: k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        values: items.map(item => toNumOrNull(item[k])),
        changes: items.map(() => null),
      });
    }
  }

  return {
    raw,
    periods,
    rows: Array.from(rowsMap.values()),
    fullStatement: record.full_statement,
  };
}

function normalizeShareHoldings(raw: unknown): ShareHoldingPeriod[] {
  if (!raw) return [];

  const toPct = (v: unknown): number | undefined => {
    if (v === null || v === undefined || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number(String(v).replace('%', '').trim());
    return Number.isFinite(n) ? n : undefined;
  };

  // Shape A: Array of period objects
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map(item => {
        const period = String(item.period ?? item.quarter ?? item.date ?? item.name ?? '');
        const breakdown = (item.holders ?? item.data ?? item.holdings ?? item) as Record<string, unknown>;
        return {
          period,
          promoters: toPct(breakdown.promoter ?? breakdown.promoters ?? breakdown.Promoter ?? breakdown.Promoters),
          fii: toPct(breakdown.fii ?? breakdown.fiis ?? breakdown.FII ?? breakdown.FIIs ?? breakdown.foreign_institutions),
          dii: toPct(breakdown.dii ?? breakdown.diis ?? breakdown.DII ?? breakdown.DIIs ?? breakdown.domestic_institutions),
          mutualFunds: toPct(breakdown.mutual_funds ?? breakdown.mf ?? breakdown['Mutual Funds']),
          public: toPct(breakdown.public ?? breakdown.retail ?? breakdown.Public ?? breakdown.Retail),
          others: toPct(breakdown.others ?? breakdown.Others),
          raw: item,
        };
      })
      .filter(p => p.period);
  }

  // Shape B: Map of category -> [{ period, value/percentage }]
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const byPeriod = new Map<string, ShareHoldingPeriod>();
    for (const [key, list] of Object.entries(obj)) {
      if (!Array.isArray(list)) continue;
      const lowerKey = key.toLowerCase();
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        const period = String(rec.period ?? rec.date ?? rec.quarter ?? '');
        if (!period) continue;
        const existing = byPeriod.get(period) ?? { period };
        const pct = toPct(rec.value ?? rec.percentage ?? rec.holding ?? rec.pct);
        if (lowerKey.includes('promoter')) existing.promoters = pct;
        else if (lowerKey.includes('fii') || lowerKey.includes('foreign')) existing.fii = pct;
        else if (lowerKey.includes('mutual') || lowerKey === 'mf') existing.mutualFunds = pct;
        else if (lowerKey.includes('dii') || lowerKey.includes('domestic')) existing.dii = pct;
        else if (lowerKey.includes('public') || lowerKey.includes('retail')) existing.public = pct;
        else existing.others = (existing.others ?? 0) + (pct ?? 0);
        byPeriod.set(period, existing);
      }
    }
    return Array.from(byPeriod.values());
  }

  return [];
}

// ── Cached internal fetchers (throw on error so failures are NEVER cached) ──

const fetchProfileCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<CompanyProfileData>(`/${encodeURIComponent(isin)}/profile`),
  ['upstox-fund-profile'],
  { revalidate: CACHE_TTL_PROFILE_SEC }
);

const fetchKeyRatiosCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<KeyRatioItem[]>(`/${encodeURIComponent(isin)}/key-ratios`),
  ['upstox-fund-ratios'],
  { revalidate: CACHE_TTL_RATIOS_SEC }
);

const fetchIncomeCached = unstable_cache(
  async (isin: string, type: StatementType, period: StatementPeriod, fs: boolean) => {
    const qs = new URLSearchParams({ type, period, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/income-statement?${qs.toString()}`);
  },
  ['upstox-fund-income'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchBalanceCached = unstable_cache(
  async (isin: string, type: StatementType, fs: boolean) => {
    const qs = new URLSearchParams({ type, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/balance-sheet?${qs.toString()}`);
  },
  ['upstox-fund-balance'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchCashFlowCached = unstable_cache(
  async (isin: string, type: StatementType, fs: boolean) => {
    const qs = new URLSearchParams({ type, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/cash-flow?${qs.toString()}`);
  },
  ['upstox-fund-cashflow'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchShareHoldingsCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/share-holdings`),
  ['upstox-fund-shareholdings'],
  { revalidate: CACHE_TTL_PROFILE_SEC }
);

const fetchCompetitorsCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<CompetitorItem[]>(`/${encodeURIComponent(isin)}/competitors`),
  ['upstox-fund-competitors'],
  { revalidate: CACHE_TTL_PROFILE_SEC }
);

// ── Public safe wrappers (never throw to UI) ──

export async function getCompanyProfile(isin: string): Promise<CompanyProfileData | null> {
  try {
    return await fetchProfileCached(isin.toUpperCase());
  } catch (err) {
    fundamentalsLogger.warn(`Profile unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getKeyRatios(isin: string): Promise<KeyRatioItem[] | null> {
  try {
    const data = await fetchKeyRatiosCached(isin.toUpperCase());
    return Array.isArray(data) ? data : null;
  } catch (err) {
    fundamentalsLogger.warn(`Key ratios unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getIncomeStatement(
  isin: string,
  options: { type?: StatementType; period?: StatementPeriod; fs?: boolean } = {}
): Promise<FinancialStatementData | null> {
  try {
    const raw = await fetchIncomeCached(
      isin.toUpperCase(),
      options.type ?? 'consolidated',
      options.period ?? 'yearly',
      options.fs ?? false
    );
    return normalizeStatementData(raw);
  } catch (err) {
    fundamentalsLogger.warn(`Income statement unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getBalanceSheet(
  isin: string,
  options: { type?: StatementType; fs?: boolean } = {}
): Promise<FinancialStatementData | null> {
  try {
    const raw = await fetchBalanceCached(isin.toUpperCase(), options.type ?? 'consolidated', options.fs ?? false);
    return normalizeStatementData(raw);
  } catch (err) {
    fundamentalsLogger.warn(`Balance sheet unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getCashFlow(
  isin: string,
  options: { type?: StatementType; fs?: boolean } = {}
): Promise<FinancialStatementData | null> {
  try {
    const raw = await fetchCashFlowCached(isin.toUpperCase(), options.type ?? 'consolidated', options.fs ?? false);
    return normalizeStatementData(raw);
  } catch (err) {
    fundamentalsLogger.warn(`Cash flow unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getShareHoldings(isin: string): Promise<ShareHoldingPeriod[] | null> {
  try {
    const raw = await fetchShareHoldingsCached(isin.toUpperCase());
    const normalized = normalizeShareHoldings(raw);
    return normalized.length > 0 ? normalized : null;
  } catch (err) {
    fundamentalsLogger.warn(`Share holdings unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}

export async function getCompetitors(isin: string): Promise<CompetitorItem[] | null> {
  try {
    const data = await fetchCompetitorsCached(isin.toUpperCase());
    return Array.isArray(data) ? data : null;
  } catch (err) {
    fundamentalsLogger.warn(`Competitors unavailable for ${isin}:`, (err as Error).message);
    return null;
  }
}
