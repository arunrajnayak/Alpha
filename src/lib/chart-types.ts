export interface CandleData {
  time: string | number;  // YYYY-MM-DD for daily/weekly/monthly, Unix timestamp in seconds for intraday
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleBarStats {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** Format volume count matching Kite / TradingView notation (e.g. 559.99K, 1.25M) */
export function formatVolume(vol: number): string {
  if (vol >= 10_000_000) {
    return (vol / 1_000_000).toFixed(2) + 'M';
  }
  if (vol >= 1_000_000) {
    return (vol / 1_000_000).toFixed(2) + 'M';
  }
  if (vol >= 1_000) {
    return (vol / 1_000).toFixed(2) + 'K';
  }
  return vol.toLocaleString('en-IN');
}

export interface TradeMarker {
  time: string | number;  // YYYY-MM-DD or Unix timestamp in seconds
  type: 'BUY' | 'SELL';
  price: number;
  quantity: number;
}

export type ChartInterval = '5minute' | 'day' | 'week' | 'month';
export type ChartPeriod = '1D' | '2D' | '5D' | '1M' | '3M' | '6M' | '1Y' | '2Y' | '5Y' | 'MAX';

export interface IndicatorPoint {
  time: string | number;
  value: number;
}

export interface IndicatorsData {
  dma10?: IndicatorPoint[];
  dma20?: IndicatorPoint[];
  dma50?: IndicatorPoint[];
  dma100?: IndicatorPoint[];
  dma200?: IndicatorPoint[];
  vwap?: IndicatorPoint[];
}

/** Map a ChartPeriod to the approximate number of calendar days to subtract from today */
export function periodToDays(period: ChartPeriod): number {
  switch (period) {
    case '1D': return 1;
    case '2D': return 2;
    case '5D': return 7;   // 5 trading sessions ~ 7 calendar days
    case '1M': return 30;
    case '3M': return 90;
    case '6M': return 180;
    case '1Y': return 365;
    case '2Y': return 730;
    case '5Y': return 1825;
    case 'MAX': return 3650; // 10 years (Upstox API max limit)
  }
}

/** Map a ChartPeriod to the number of months to subtract from today */
export function periodToMonths(period: ChartPeriod): number {
  switch (period) {
    case '1D': return 1;
    case '2D': return 1;
    case '5D': return 1;
    case '1M': return 1;
    case '3M': return 3;
    case '6M': return 6;
    case '1Y': return 12;
    case '2Y': return 24;
    case '5Y': return 60;
    case 'MAX': return 120; // 10 years
  }
}

/**
 * Calculate Simple Moving Average (SMA / DMA)
 * Assumes candles are sorted ascending by time.
 */
export function calculateSMA(candles: CandleData[], period: number): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  if (candles.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  result.push({
    time: candles[period - 1].time,
    value: Number((sum / period).toFixed(2)),
  });

  for (let i = period; i < candles.length; i++) {
    sum += candles[i].close - candles[i - period].close;
    result.push({
      time: candles[i].time,
      value: Number((sum / period).toFixed(2)),
    });
  }
  return result;
}

const IST_OFFSET_SECONDS = 19800;

/**
 * Fast IST YYYY-MM-DD from Unix epoch seconds using integer arithmetic.
 * Avoids expensive Intl.DateTimeFormat allocations from toLocaleDateString inside loops.
 */
export function epochToISTDateString(epochSeconds: number): string {
  const d = new Date((epochSeconds + IST_OFFSET_SECONDS) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Calculate intraday VWAP for 5-minute candles.
 * Resets each trading day at session open (09:15 IST).
 */
export function calculateVWAP(candles: CandleData[]): IndicatorPoint[] {
  const result: IndicatorPoint[] = [];
  let currentDay = '';
  let cumTypicalVol = 0;
  let cumVol = 0;

  for (const c of candles) {
    // Determine the calendar day in IST (Asia/Kolkata)
    const dateStr = typeof c.time === 'number'
      ? epochToISTDateString(c.time)
      : String(c.time).slice(0, 10);

    if (dateStr !== currentDay) {
      currentDay = dateStr;
      cumTypicalVol = 0;
      cumVol = 0;
    }

    const typicalPrice = (c.high + c.low + c.close) / 3;
    const vol = c.volume || 0;
    cumTypicalVol += typicalPrice * vol;
    cumVol += vol;

    if (cumVol > 0) {
      result.push({
        time: c.time,
        value: Number((cumTypicalVol / cumVol).toFixed(2)),
      });
    }
  }
  return result;
}

/**
 * Aggregate ascending daily candles into weekly candles (keyed by Monday YYYY-MM-DD).
 * Allows instant client-side D -> W switching with zero network calls.
 */
export function aggregateDailyToWeekly(dailyCandles: CandleData[]): CandleData[] {
  if (!dailyCandles || dailyCandles.length === 0) return [];
  const result: CandleData[] = [];
  let currentKey = '';
  let current: CandleData | null = null;

  for (const c of dailyCandles) {
    const weekKey = getMondayOfWeek(String(c.time));
    if (weekKey !== currentKey) {
      if (current) result.push(current);
      currentKey = weekKey;
      current = {
        time: weekKey,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume || 0,
      };
    } else if (current) {
      if (c.high > current.high) current.high = c.high;
      if (c.low < current.low) current.low = c.low;
      current.close = c.close;
      current.volume += c.volume || 0;
    }
  }
  if (current) result.push(current);
  return result;
}

/**
 * Aggregate ascending daily candles into monthly candles (keyed by YYYY-MM-01).
 * Allows instant client-side D -> M switching with zero network calls.
 */
export function aggregateDailyToMonthly(dailyCandles: CandleData[]): CandleData[] {
  if (!dailyCandles || dailyCandles.length === 0) return [];
  const result: CandleData[] = [];
  let currentKey = '';
  let current: CandleData | null = null;

  for (const c of dailyCandles) {
    const monthKey = getFirstOfMonth(String(c.time));
    if (monthKey !== currentKey) {
      if (current) result.push(current);
      currentKey = monthKey;
      current = {
        time: monthKey,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume || 0,
      };
    } else if (current) {
      if (c.high > current.high) current.high = c.high;
      if (c.low < current.low) current.low = c.low;
      current.close = c.close;
      current.volume += c.volume || 0;
    }
  }
  if (current) result.push(current);
  return result;
}

export interface ChartIndicatorToggles {
  dma10?: boolean;
  dma20?: boolean;
  dma50?: boolean;
  dma100?: boolean;
  dma200?: boolean;
  vwap?: boolean;
}

export type ChartViewMode = 'tradingview' | 'portfolio';

export const DEFAULT_RIGHT_OFFSET = 8;

export interface ChartPreferences {
  interval: ChartInterval;
  period?: ChartPeriod | null;
  visibleIndicators: ChartIndicatorToggles;
  barSpacingByInterval?: Partial<Record<ChartInterval, number>>;
  rightOffsetByInterval?: Partial<Record<ChartInterval, number>>;
  periodByInterval?: Partial<Record<ChartInterval, ChartPeriod | null>>;
  chartViewMode?: ChartViewMode;
  isLogScale?: boolean;
}

export const DEFAULT_CHART_PREFERENCES: ChartPreferences = {
  interval: 'day',
  period: null,
  visibleIndicators: {
    dma10: true,
    dma20: true,
    dma50: true,
    dma100: true,
    dma200: true,
    vwap: true,
  },
  barSpacingByInterval: {},
  rightOffsetByInterval: {},
  periodByInterval: {},
  chartViewMode: 'tradingview',
  isLogScale: false,
};

const CHART_PREFS_STORAGE_KEY = 'alpha_chart_preferences_v1';

/**
 * Normalize Indian equity symbols to TradingView ticker format.
 * Examples:
 *  - RELIANCE -> NSE:RELIANCE
 *  - M&M -> NSE:M_M
 *  - BAJAJ-AUTO -> NSE:BAJAJ_AUTO
 *  - L&TFH -> NSE:L_TFH
 */
export function toTradingViewSymbol(symbol: string): string {
  if (!symbol) return '';
  const cleaned = symbol.trim().toUpperCase().replace(/&/g, '_').replace(/-/g, '_');
  if (cleaned.startsWith('NSE:') || cleaned.startsWith('BSE:')) {
    return cleaned;
  }
  return `NSE:${cleaned}`;
}

export const MIN_BAR_SPACING = 1;
export const MAX_BAR_SPACING = 25;

export const VALID_PERIODS_BY_INTERVAL: Record<ChartInterval, ChartPeriod[]> = {
  '5minute': ['1D', '2D', '5D', '1M'],
  day: ['1M', '3M', '6M', '1Y', '2Y', '5Y', 'MAX'],
  week: ['6M', '1Y', '2Y', '5Y', 'MAX'],
  month: ['1Y', '2Y', '5Y', 'MAX'],
};

/** Check if a period is appropriate for a given interval */
export function isPeriodValidForInterval(interval: ChartInterval, period: ChartPeriod | null): boolean {
  if (!period) return false;
  return VALID_PERIODS_BY_INTERVAL[interval]?.includes(period) ?? false;
}

/** Get standard initial period for an interval if none is saved */
export function getDefaultPeriodForInterval(interval: ChartInterval): ChartPeriod {
  switch (interval) {
    case '5minute':
      return '1D';
    case 'day':
      return '1Y';
    case 'week':
      return '5Y';
    case 'month':
      return 'MAX';
  }
}

/**
 * Returns the YYYY-MM-DD string for the Monday of the week containing the given date string.
 * Uses UTC arithmetic on YYYY-MM-DD to be completely timezone-immune.
 */
export function getMondayOfWeek(dateStr: string): string {
  const clean = dateStr.slice(0, 10);
  const d = new Date(clean + 'T00:00:00Z');
  const day = d.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diff = day === 0 ? 6 : day - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the YYYY-MM-01 string for the 1st of the month for the given date string.
 */
export function getFirstOfMonth(dateStr: string): string {
  return dateStr.slice(0, 7) + '-01';
}

/**
 * Load chart preferences from localStorage with fallback to defaults.
 */
export function loadChartPreferences(): ChartPreferences {
  if (typeof window === 'undefined') {
    return DEFAULT_CHART_PREFERENCES;
  }
  try {
    const raw = localStorage.getItem(CHART_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_PREFERENCES;
    const parsed = JSON.parse(raw);

    // Sanitize bar spacing to avoid corrupt / inflated values pushing candles off-screen
    const sanitizedBarSpacing: Partial<Record<ChartInterval, number>> = {};
    if (parsed.barSpacingByInterval && typeof parsed.barSpacingByInterval === 'object') {
      for (const [key, val] of Object.entries(parsed.barSpacingByInterval)) {
        if (typeof val === 'number' && isFinite(val) && val >= MIN_BAR_SPACING && val <= MAX_BAR_SPACING) {
          sanitizedBarSpacing[key as ChartInterval] = Number(val.toFixed(2));
        }
      }
    }

    return {
      interval: parsed.interval ?? DEFAULT_CHART_PREFERENCES.interval,
      period: parsed.period !== undefined ? parsed.period : null,
      visibleIndicators: {
        ...DEFAULT_CHART_PREFERENCES.visibleIndicators,
        ...(parsed.visibleIndicators || {}),
      },
      barSpacingByInterval: sanitizedBarSpacing,
      rightOffsetByInterval: parsed.rightOffsetByInterval || {},
      periodByInterval: parsed.periodByInterval || {},
      chartViewMode: parsed.chartViewMode ?? DEFAULT_CHART_PREFERENCES.chartViewMode,
      isLogScale: parsed.isLogScale ?? DEFAULT_CHART_PREFERENCES.isLogScale,
    };
  } catch {
    return DEFAULT_CHART_PREFERENCES;
  }
}

/**
 * Persist partial chart preferences into localStorage.
 */
export function saveChartPreferences(update: Partial<ChartPreferences>): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadChartPreferences();

    const sanitizedUpdateBarSpacing: Partial<Record<ChartInterval, number>> = {};
    if (update.barSpacingByInterval) {
      for (const [key, val] of Object.entries(update.barSpacingByInterval)) {
        if (typeof val === 'number' && isFinite(val)) {
          sanitizedUpdateBarSpacing[key as ChartInterval] = Number(
            Math.min(MAX_BAR_SPACING, Math.max(MIN_BAR_SPACING, val)).toFixed(2)
          );
        }
      }
    }

    const next: ChartPreferences = {
      interval: update.interval ?? current.interval,
      period: update.period !== undefined ? update.period : current.period,
      visibleIndicators: update.visibleIndicators
        ? { ...current.visibleIndicators, ...update.visibleIndicators }
        : current.visibleIndicators,
      barSpacingByInterval: {
        ...current.barSpacingByInterval,
        ...sanitizedUpdateBarSpacing,
      },
      rightOffsetByInterval: update.rightOffsetByInterval
        ? { ...current.rightOffsetByInterval, ...update.rightOffsetByInterval }
        : current.rightOffsetByInterval,
      periodByInterval: update.periodByInterval
        ? { ...current.periodByInterval, ...update.periodByInterval }
        : current.periodByInterval,
      chartViewMode: update.chartViewMode ?? current.chartViewMode,
      isLogScale: update.isLogScale !== undefined ? update.isLogScale : current.isLogScale,
    };
    localStorage.setItem(CHART_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Normalizes any candle time (string 'YYYY-MM-DD', ISO string, or numeric epoch seconds)
 * to epoch seconds for strict sorting and comparison.
 */
export function candleTimeToEpochSeconds(time: string | number): number {
  if (typeof time === 'number') {
    return time;
  }
  const str = String(time).trim();
  const asNum = Number(str);
  if (!isNaN(asNum) && asNum > 100_000_000) {
    return asNum;
  }
  if (str.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return Math.floor(Date.parse(str + 'T00:00:00Z') / 1000);
  }
  const parsed = Date.parse(str);
  if (!isNaN(parsed)) {
    return Math.floor(parsed / 1000);
  }
  return 0;
}

/**
 * Validates, repairs, deduplicates, and sorts candle data strictly ascending by time.
 * Lightweight Charts strictly requires that:
 * 1. Every bar has time > prevBar.time
 * 2. OHLC values are valid finite numbers
 * 3. Low <= Open, Close <= High
 * 4. Prices are strictly positive for logarithmic scale rendering
 */
export function sanitizeCandles(candles: CandleData[]): CandleData[] {
  if (!candles || candles.length === 0) return [];

  // Schwartzian transform: compute epoch once per candle before sorting
  const decorated: Array<{ epoch: number; candle: CandleData }> = [];
  for (const c of candles) {
    if (!c) continue;
    const epoch = candleTimeToEpochSeconds(c.time);
    if (!epoch || epoch <= 0) continue;

    const open = Number(c.open);
    const high = Number(c.high);
    const low = Number(c.low);
    const close = Number(c.close);

    // Check that prices are finite and strictly positive (protects log-scale & Lightweight Charts)
    if (!isFinite(open) || !isFinite(high) || !isFinite(low) || !isFinite(close)) continue;
    if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;

    // Repair inverted / inconsistent OHLC from upstream anomalies
    const trueHigh = Math.max(high, open, close);
    const trueLow = Math.min(low, open, close);
    const vol = (typeof c.volume === 'number' && isFinite(c.volume) && c.volume >= 0) ? c.volume : 0;

    decorated.push({
      epoch,
      candle: {
        time: c.time,
        open,
        high: trueHigh,
        low: trueLow,
        close,
        volume: vol,
      },
    });
  }

  if (decorated.length === 0) return [];

  // Sort ascending by precomputed numeric epoch
  decorated.sort((a, b) => a.epoch - b.epoch);

  const clean: CandleData[] = [];
  let prevEpoch: number | null = null;

  for (const item of decorated) {
    if (prevEpoch !== null && item.epoch === prevEpoch) {
      // Duplicate timestamp: overwrite previous entry with the later one
      if (clean.length > 0) {
        clean[clean.length - 1] = item.candle;
      }
      continue;
    }
    if (prevEpoch !== null && item.epoch < prevEpoch) {
      continue;
    }
    prevEpoch = item.epoch;
    clean.push(item.candle);
  }

  return clean;
}


