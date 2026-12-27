import { colors as palette } from '@/lib/designTokens';

/**
 * Shared sector color & display-label helpers.
 * Single source of truth for SectorAllocationChart, SectorHistoryChart, and HoldingsTable.
 */

export const SECTOR_COLORS: Record<string, string> = {
  'Financial Services': palette['accent-violet'],
  'Engineering & Capital Goods': palette['accent-blue'],
  'Software Services': palette['accent-cyan'],
  'Chemicals': palette['accent-emerald'],
  'Healthcare': '#F43F5E',
  'FMCG': palette['accent-amber'],
  'Metals': palette['accent-indigo'],
  'Real Estate': '#EC4899',
  'IT': '#14B8A6',
  'Energy': palette['accent-red'],
  'Textiles': '#A855F7',
  'Retail': '#22C55E',
  'Trading': '#0EA5E9',
  'Auto Ancillary': '#F97316',
  'Logistics': palette['axis-secondary'],
  'Media & Entertainment': '#D946EF',
  'Telecom': '#84CC16',
  'Consumer Durables': '#FACC15',
  'Defence': '#78716C',
  'Unknown': '#475569',
  'Other': '#64748B',
};

export const SHORT_SECTOR_NAMES: Record<string, string> = {
  'Financial Services': 'Financials',
  'Engineering & Capital Goods': 'Capex',
  'Software Services': 'Software',
  'Chemicals': 'Chem',
  'Healthcare': 'Health',
  'FMCG': 'FMCG',
  'Metals': 'Metals',
  'Real Estate': 'Realty',
  'IT': 'IT',
  'Energy': 'Energy',
  'Textiles': 'Textile',
  'Retail': 'Retail',
  'Trading': 'Trade',
  'Auto Ancillary': 'Auto',
  'Logistics': 'Logistic',
  'Media & Entertainment': 'Media',
  'Telecom': 'Telecom',
  'Consumer Durables': 'Consumer',
  'Defence': 'Defence',
  'Tourism & Hospitality': 'Tourism',
  'Education & Training': 'Education',
  'Dairy Products': 'Dairy',
};

/**
 * Deterministic full-string hash (djb2) so distinct sectors sharing the same
 * first letter (e.g. Refineries, Retail, Real Estate) get visually distinct hues.
 */
function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getSectorLabel(sector: string): string {
  return SHORT_SECTOR_NAMES[sector] || sector;
}

export function getSectorColor(sector: string): string {
  if (SECTOR_COLORS[sector]) return SECTOR_COLORS[sector];
  const hash = hashString(sector);
  const hue = hash % 360;
  const sat = 58 + (hash % 18); // 58–75%
  const light = 48 + ((hash >> 4) % 14); // 48–61%
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}
