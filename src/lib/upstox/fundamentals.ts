import 'server-only';

import { unstable_cache } from 'next/cache';
import { getAccessToken } from './auth';
import { logger } from '@/lib/logger';

const fundamentalsLogger = logger.scope('UpstoxFundamentals');

const FUNDAMENTALS_BASE = 'https://api.upstox.com/v2/fundamentals';
const CACHE_TTL_PROFILE_SEC = 24 * 60 * 60; // 24 hours
const CACHE_TTL_RATIOS_SEC = 6 * 60 * 60;   // 6 hours
const CACHE_TTL_STATEMENTS_SEC = 12 * 60 * 60; // 12 hours

// ── Types matching verified Upstox /v2/fundamentals/{isin}/* schemas ──

export interface CompanyProfileData {
  company_profile?: string;
  description?: string;
  sector?: string;
  industry?: string;
  sector_market_cap_inr?: string | number;
  sector_market_cap_usd?: string | number;
  [key: string]: unknown;
}

export interface KeyRatioItem {
  name: string;
  company_value: string;
  sector_value: string;
}

export type StatementType = 'consolidated' | 'standalone';
export type StatementPeriod = 'yearly' | 'quarterly';

export interface FinancialStatementData {
  raw: unknown;
  unitsIn?: string;
  periods: string[]; // oldest-first for charts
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
  dii?: number; // mutual_funds + other_dii
  mutualFunds?: number;
  otherDii?: number;
  public?: number; // retail_and_other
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
  // Note: Do NOT pass `cache: 'no-store'` here — this function runs inside
  // `unstable_cache()`, and Next.js forbids `no-store` inside cached scopes.
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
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

function toNumOrNull(val: unknown): number | string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[₹,%+]/g, '').replace(/,/g, '').trim();
    const parsed = Number(cleaned);
    return cleaned !== '' && Number.isFinite(parsed) ? parsed : val;
  }
  return null;
}

function prettyLabel(key: string): string {
  return key
    .replace(/^total_/, 'Total ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * Normalize verified Upstox income-statement / balance-sheet / cash-flow shapes
 * into chronological (oldest-first) chart & table rows.
 */
function normalizeStatementData(raw: unknown): FinancialStatementData {
  if (!raw || typeof raw !== 'object') {
    return { raw, periods: [], rows: [] };
  }

  const record = raw as Record<string, unknown>;
  const unitsIn = typeof record.units_in === 'string' ? record.units_in : undefined;
  const fullStatement = record.full_statement ?? undefined;

  // Shape 1: income_statement / cash_flow => [{ category, history: [{ value, period, change? }] }]
  const groupedArr = (Array.isArray(record.income_statement)
    ? record.income_statement
    : Array.isArray(record.cash_flow)
    ? record.cash_flow
    : null) as Array<{ category?: string; history?: Array<{ value?: unknown; period?: string; change?: unknown }> }> | null;

  if (groupedArr && groupedArr.length > 0) {
    // Collect unique periods in chronological order (API returns newest-first -> reverse)
    const rawPeriods: string[] = [];
    const seen = new Set<string>();
    for (const g of groupedArr) {
      if (!Array.isArray(g.history)) continue;
      for (const h of g.history) {
        const p = String(h.period ?? '');
        if (p && !seen.has(p)) {
          seen.add(p);
          rawPeriods.push(p);
        }
      }
    }
    const periods = rawPeriods.slice().reverse();

    const rows = groupedArr
      .filter(g => Boolean(g.category && Array.isArray(g.history)))
      .map(g => {
        const byPeriod = new Map((g.history ?? []).map(h => [String(h.period ?? ''), h]));
        return {
          category: String(g.category),
          label: prettyLabel(String(g.category)),
          values: periods.map(p => toNumOrNull(byPeriod.get(p)?.value)),
          changes: periods.map(p => toNumOrNull(byPeriod.get(p)?.change)),
        };
      });

    return { raw, unitsIn, periods, rows, fullStatement };
  }

  // Shape 2: balance-sheet => { history: [{ total_asset, total_liability, period }] }
  if (Array.isArray(record.history) && record.history.length > 0) {
    const items = (record.history as Array<Record<string, unknown>>).slice().reverse();
    const periods = items.map(i => String(i.period ?? ''));
    const fieldKeys = new Set<string>();
    for (const item of items) {
      for (const k of Object.keys(item)) {
        if (k !== 'period' && k !== 'date' && k !== 'year') fieldKeys.add(k);
      }
    }
    const rows = Array.from(fieldKeys).map(k => ({
      category: k,
      label: prettyLabel(k),
      values: items.map(item => toNumOrNull(item[k])),
      changes: items.map(() => null),
    }));
    return { raw, unitsIn, periods, rows, fullStatement };
  }

  return { raw, unitsIn, periods: [], rows: [], fullStatement };
}

/**
 * Normalize verified Upstox share-holdings shape:
 * [{ category: 'promoters'|'fii'|'mutual_funds'|'other_dii'|'retail_and_other', history: [{ value, period }] }]
 */
function normalizeShareHoldings(raw: unknown): ShareHoldingPeriod[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];

  const toPct = (v: unknown): number | undefined => {
    if (v === null || v === undefined || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number(String(v).replace('%', '').trim());
    return Number.isFinite(n) ? n : undefined;
  };

  const periodOrder: string[] = [];
  const byPeriod = new Map<string, ShareHoldingPeriod>();

  for (const item of raw as Array<{ category?: string; history?: Array<{ value?: unknown; period?: string }> }>) {
    if (!item?.category || !Array.isArray(item.history)) continue;
    const cat = item.category.toLowerCase();

    for (const h of item.history) {
      const period = String(h.period ?? '');
      if (!period) continue;
      if (!byPeriod.has(period)) {
        periodOrder.push(period);
        byPeriod.set(period, { period });
      }
      const entry = byPeriod.get(period)!;
      const pct = toPct(h.value);
      if (pct === undefined) continue;

      if (cat.includes('promoter')) entry.promoters = pct;
      else if (cat === 'fii' || cat.includes('foreign')) entry.fii = pct;
      else if (cat === 'mutual_funds') {
        entry.mutualFunds = pct;
        entry.dii = Number(((entry.otherDii ?? 0) + pct).toFixed(2));
      } else if (cat.includes('dii')) {
        entry.otherDii = pct;
        entry.dii = Number(((entry.mutualFunds ?? 0) + pct).toFixed(2));
      } else if (cat.includes('retail') || cat.includes('public')) {
        entry.public = pct;
      }
    }
  }

  // API returns newest-first -> reverse so chart reads oldest -> newest left-to-right
  return periodOrder
    .slice()
    .reverse()
    .map(p => byPeriod.get(p)!)
    .filter(Boolean);
}

// ── Cached internal fetchers (throw on error so failures are NEVER cached) ──

const fetchProfileCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<CompanyProfileData>(`/${encodeURIComponent(isin)}/profile`),
  ['upstox-fund-profile-v2'],
  { revalidate: CACHE_TTL_PROFILE_SEC }
);

const fetchKeyRatiosCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<KeyRatioItem[]>(`/${encodeURIComponent(isin)}/key-ratios`),
  ['upstox-fund-ratios-v2'],
  { revalidate: CACHE_TTL_RATIOS_SEC }
);

const fetchIncomeCached = unstable_cache(
  async (isin: string, type: StatementType, period: StatementPeriod, fs: boolean) => {
    const qs = new URLSearchParams({ type, period, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/income-statement?${qs.toString()}`);
  },
  ['upstox-fund-income-v2'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchBalanceCached = unstable_cache(
  async (isin: string, type: StatementType, fs: boolean) => {
    const qs = new URLSearchParams({ type, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/balance-sheet?${qs.toString()}`);
  },
  ['upstox-fund-balance-v2'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchCashFlowCached = unstable_cache(
  async (isin: string, type: StatementType, fs: boolean) => {
    const qs = new URLSearchParams({ type, ...(fs ? { fs: 'true' } : {}) });
    return fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/cash-flow?${qs.toString()}`);
  },
  ['upstox-fund-cashflow-v2'],
  { revalidate: CACHE_TTL_STATEMENTS_SEC }
);

const fetchShareHoldingsCached = unstable_cache(
  async (isin: string) => fetchFundamentalsJSON<unknown>(`/${encodeURIComponent(isin)}/share-holdings`),
  ['upstox-fund-shareholdings-v2'],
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

export async function getCompetitors(_isin: string): Promise<CompetitorItem[] | null> {
  // Upstox /v2/fundamentals/{isin}/competitors currently returns HTTP 400 without
  // extra parameters; local SectorMapping peers already power the Peers tab.
  void _isin;
  return null;
}
