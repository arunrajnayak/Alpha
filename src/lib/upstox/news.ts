import 'server-only';

import { unstable_cache } from 'next/cache';
import { getAccessToken } from './auth';
import { logger } from '@/lib/logger';

const newsLogger = logger.scope('UpstoxNews');

const NEWS_ENDPOINT = 'https://api.upstox.com/v2/news';
const CACHE_TTL_NEWS_SEC = 15 * 60; // 15 minutes
const MAX_KEYS_PER_REQUEST = 30;

export interface UpstoxNewsArticle {
  heading: string;
  summary: string;
  thumbnail: string | null;
  articleLink: string;
  publishedTime: number; // Unix ms
  instrumentKey: string;
}

interface RawNewsArticle {
  heading?: string;
  summary?: string;
  thumbnail?: string | null;
  article_link?: string;
  published_time?: number;
}

interface RawNewsResponse {
  status?: string;
  data?: Record<string, RawNewsArticle[]>;
}

async function resolveNewsToken(): Promise<string> {
  const analyticsToken = process.env.UPSTOX_ANALYTICS_TOKEN?.trim();
  if (analyticsToken) return analyticsToken;
  const accessToken = await getAccessToken();
  if (accessToken) return accessToken;
  throw new Error('No Upstox token available for News API');
}

const fetchNewsBatchCached = unstable_cache(
  async (sortedKeysCsv: string, pageSize: number): Promise<Record<string, UpstoxNewsArticle[]>> => {
    const token = await resolveNewsToken();
    const qs = new URLSearchParams({
      category: 'instrument_keys',
      instrument_keys: sortedKeysCsv,
      page_number: '1',
      page_size: String(Math.min(100, Math.max(1, pageSize))),
    });

    const res = await fetch(`${NEWS_ENDPOINT}?${qs.toString()}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      throw new Error(`Upstox News API HTTP ${res.status}`);
    }

    const json = (await res.json()) as RawNewsResponse;
    const out: Record<string, UpstoxNewsArticle[]> = {};
    const rawData = json?.data;
    if (!rawData || typeof rawData !== 'object') return out;

    for (const [instrumentKey, list] of Object.entries(rawData)) {
      if (!Array.isArray(list)) continue;
      out[instrumentKey] = list
        .filter((item): item is Required<Pick<RawNewsArticle, 'heading' | 'article_link'>> & RawNewsArticle =>
          Boolean(item?.heading && item?.article_link)
        )
        .map(item => ({
          heading: item.heading.trim(),
          summary: (item.summary ?? '').trim(),
          thumbnail: item.thumbnail?.trim() || null,
          articleLink: item.article_link.trim(),
          publishedTime: Number(item.published_time ?? 0),
          instrumentKey,
        }))
        .sort((a, b) => b.publishedTime - a.publishedTime);
    }

    return out;
  },
  ['upstox-news-v1'],
  { revalidate: CACHE_TTL_NEWS_SEC }
);

/**
 * Fetch news from the past 7 days for up to N instrument keys (batched in chunks of 30).
 */
export async function getNewsByInstrumentKeys(
  instrumentKeys: string[],
  pageSize = 20
): Promise<Record<string, UpstoxNewsArticle[]>> {
  const unique = Array.from(new Set(instrumentKeys.map(k => k.trim()).filter(Boolean))).sort();
  if (unique.length === 0) return {};

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += MAX_KEYS_PER_REQUEST) {
    chunks.push(unique.slice(i, i + MAX_KEYS_PER_REQUEST));
  }

  const merged: Record<string, UpstoxNewsArticle[]> = {};
  const results = await Promise.allSettled(
    chunks.map(chunk => fetchNewsBatchCached(chunk.join(','), pageSize))
  );

  for (const r of results) {
    if (r.status === 'fulfilled') {
      Object.assign(merged, r.value);
    } else {
      newsLogger.warn('News fetch batch failed:', (r.reason as Error)?.message ?? r.reason);
    }
  }

  return merged;
}

/**
 * Convenience wrapper for a single stock's news (past 7 days).
 */
export async function getStockNews(instrumentKey: string, pageSize = 10): Promise<UpstoxNewsArticle[]> {
  if (!instrumentKey?.trim()) return [];
  const map = await getNewsByInstrumentKeys([instrumentKey], pageSize);
  return map[instrumentKey.trim()] ?? [];
}
