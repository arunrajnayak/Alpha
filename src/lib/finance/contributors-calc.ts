import { PortfolioEngine } from '@/lib/portfolio-engine';
import { istDayOfWeek, todayISTYmd, utcMidnightOfISTDate } from '@/lib/tz';
import type {
  ContributorPeriodKey,
  MarketCapCategory,
  PeriodContributorData,
  PeriodContributorsResponse,
  PeriodStockContributor,
  StockPeriodActivity,
} from '@/lib/types';

export const PERIOD_LABELS: Record<ContributorPeriodKey, string> = {
  WTD: 'Week to Date',
  '7D': 'Last 7 Days',
  MTD: 'Month to Date',
  '30D': 'Last 30 Days',
  YTD: 'Year to Date',
  '1Y': 'Last 1 Year',
  ALL: 'All Time',
};

export interface PeriodWindow {
  key: ContributorPeriodKey;
  label: string;
  startYmd: string;
  endYmd: string;
  baselineCutoffYmd: string | null; // null for ALL
}

interface BaselineEntry {
  qty: number;
  price: number;
  value: number;
}

interface PeriodFlowEntry {
  buysValue: number;
  buysQty: number;
  sellsValue: number;
  sellsQty: number;
  splitFactor: number;
}

export interface ResolvedTx {
  date: Date;
  ymd: string;
  symbol: string;
  type: string;
  quantity: number;
  price: number;
  splitRatio: number | null;
  newSymbol: string | null;
}

export interface ContributorMarketContext {
  todayYmd: string;
  effectiveEndYmd: string;
  isLive: boolean;
  marketStatus: 'OPEN' | 'PRE_OPEN' | 'CLOSED';
}

export interface ContributorComputationInput {
  ctx: ContributorMarketContext;
  transactions: ResolvedTx[];
  symbolMappings: { oldSymbol: string; newSymbol: string }[];
  stockHistory: { date: Date; symbol: string; close: number }[];
  fallbackPriceMap: Map<string, number>;
  livePriceMap: Map<string, number>;
  sectorMap: Map<string, string>;
  amfiMap: Map<string, MarketCapCategory>;
  historyLookbackYmd: string;
}

export function round2(n: number): number {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Shifts a YYYY-MM-DD calendar date by `deltaDays` in pure UTC calendar arithmetic. */
export function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

/** Subtracts `years` calendar years from a YYYY-MM-DD date in UTC. */
export function subYearsYmd(ymd: string, years: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = new Date(Date.UTC(y - years, m - 1, d));
  if (m === 2 && d === 29 && target.getUTCMonth() === 2) {
    return new Date(Date.UTC(y - years, 1, 28)).toISOString().slice(0, 10);
  }
  return target.toISOString().slice(0, 10);
}

export function buildPeriodWindows(
  todayYmd: string,
  effectiveEndYmd: string,
  firstTxYmd: string | null
): PeriodWindow[] {
  const todayDate = utcMidnightOfISTDate(todayYmd);
  const todayDow = istDayOfWeek(todayDate);
  const mondayOffset = todayDow === 0 ? 6 : todayDow - 1;

  const wtdStart = shiftYmd(todayYmd, -mondayOffset);
  const mtdStart = `${todayYmd.slice(0, 7)}-01`;
  const ytdStart = `${todayYmd.slice(0, 4)}-01-01`;

  // Rolling windows anchor to effectiveEndYmd (todayYmd when market is live/active)
  const sevenDayStart = shiftYmd(effectiveEndYmd, -6); // today + last 6 days when live
  const thirtyDayStart = shiftYmd(effectiveEndYmd, -29);
  const oneYearStart = shiftYmd(subYearsYmd(effectiveEndYmd, 1), 1);
  const allStart = firstTxYmd ?? effectiveEndYmd;

  return [
    {
      key: 'WTD',
      label: PERIOD_LABELS.WTD,
      startYmd: wtdStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(wtdStart, -1),
    },
    {
      key: '7D',
      label: PERIOD_LABELS['7D'],
      startYmd: sevenDayStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(sevenDayStart, -1),
    },
    {
      key: 'MTD',
      label: PERIOD_LABELS.MTD,
      startYmd: mtdStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(mtdStart, -1),
    },
    {
      key: '30D',
      label: PERIOD_LABELS['30D'],
      startYmd: thirtyDayStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(thirtyDayStart, -1),
    },
    {
      key: 'YTD',
      label: PERIOD_LABELS.YTD,
      startYmd: ytdStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(ytdStart, -1),
    },
    {
      key: '1Y',
      label: PERIOD_LABELS['1Y'],
      startYmd: oneYearStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: shiftYmd(oneYearStart, -1),
    },
    {
      key: 'ALL',
      label: PERIOD_LABELS.ALL,
      startYmd: allStart,
      endYmd: effectiveEndYmd,
      baselineCutoffYmd: null,
    },
  ];
}

export function buildAliasMap(
  symbolMappings: { oldSymbol: string; newSymbol: string }[]
): Map<string, string[]> {
  const aliasMap = new Map<string, string[]>();
  for (const m of symbolMappings) {
    const oldSym = m.oldSymbol.toUpperCase().trim();
    const newSym = m.newSymbol.toUpperCase().trim();
    if (!aliasMap.has(newSym)) aliasMap.set(newSym, []);
    aliasMap.get(newSym)!.push(oldSym);
    if (!aliasMap.has(oldSym)) aliasMap.set(oldSym, []);
    aliasMap.get(oldSym)!.push(newSym);
  }
  return aliasMap;
}

interface SplitAdjustmentInterval {
  splitYmd: string;
  fromYmd: string; // inclusive
  toYmd: string;   // exclusive
  factor: number;
}

/** Log-ratio distance test: returns true if observed `priceRatio` is closer to `targetRatio` than to `1`. */
function isRatioCloserToTarget(priceRatio: number, targetRatio: number): boolean {
  if (priceRatio <= 0 || targetRatio <= 0 || targetRatio === 1) return false;
  return Math.abs(Math.log(priceRatio / targetRatio)) < Math.abs(Math.log(priceRatio));
}

export function txTypePriority(type: string): number {
  if (type === 'SYMBOL_CHANGE') return 0;
  if (type === 'SPLIT' || type === 'BONUS') return 1;
  if (type === 'BUY') return 2;
  if (type === 'SELL') return 3;
  return 4;
}

/**
 * Unadjusts split-adjusted StockHistory prices before SPLIT/BONUS dates so
 * historical closing prices align with PortfolioEngine's point-in-time quantities.
 *
 * Handles three real-world cases without misclassifying normal volatility on high
 * ratios (e.g. 2:1 bonus / 5:1 split) or Ex-Date vs Allotment-Date offsets:
 * 1. StockHistory has an unadjusted ~ratio step-drop on `exDropYmd` near `splitYmd`:
 *    - If `exDropYmd === splitYmd`: prices are already raw -> no adjustment.
 *    - If `exDropYmd < splitYmd`: only `[exDropYmd, splitYmd)` is scaled up so
 *      pre-ex-date raw prices are never double-multiplied.
 *    - If `exDropYmd > splitYmd`: only `[splitYmd, exDropYmd)` is scaled down.
 * 2. StockHistory is already split-adjusted across `splitYmd` (no step-drop,
 *    pre/post ratio closer to 1 than `ratio`): scale `< splitYmd` up by `ratio`.
 * 3. Missing price history on one side of the split: do not invent a multiplier.
 */
export function buildSplitAdjustedPriceMap(
  stockHistory: { date: Date; symbol: string; close: number }[],
  splits: ResolvedTx[],
  aliasMap: Map<string, string[]>
): Map<string, Map<string, number>> {
  const groupedActions = new Map<
    string,
    { symbol: string; splitYmd: string; combinedRatio: number }
  >();

  for (const split of splits) {
    if ((split.type !== 'SPLIT' && split.type !== 'BONUS') || !split.splitRatio || split.splitRatio <= 0 || split.splitRatio === 1) {
      continue;
    }
    const sym = split.symbol.toUpperCase();
    const key = `${sym}_${split.ymd}`;
    const existing = groupedActions.get(key) ?? {
      symbol: sym,
      splitYmd: split.ymd,
      combinedRatio: 1,
    };
    existing.combinedRatio *= split.splitRatio;
    groupedActions.set(key, existing);
  }

  // Group history rows by uppercased symbol for fast lookup per corporate action
  const historyBySym = new Map<string, Map<string, number>>();
  for (const h of stockHistory) {
    const upperSym = h.symbol.toUpperCase();
    const hYmd = h.date.toISOString().slice(0, 10);
    let symMap = historyBySym.get(upperSym);
    if (!symMap) {
      symMap = new Map<string, number>();
      historyBySym.set(upperSym, symMap);
    }
    symMap.set(hYmd, h.close);
  }

  const splitAdjustmentMap = new Map<string, SplitAdjustmentInterval[]>();
  const addAdjustment = (symbol: string, interval: SplitAdjustmentInterval) => {
    const list = splitAdjustmentMap.get(symbol);
    if (list) list.push(interval);
    else splitAdjustmentMap.set(symbol, [interval]);
  };

  for (const group of groupedActions.values()) {
    if (group.combinedRatio === 1) continue;

    // Collect deduplicated chronological series (preferring group.symbol over aliases)
    const seriesByYmd = new Map<string, number>();
    for (const alias of aliasMap.get(group.symbol) ?? []) {
      const aliasSeries = historyBySym.get(alias.toUpperCase());
      if (aliasSeries) {
        for (const [ymd, close] of aliasSeries.entries()) {
          seriesByYmd.set(ymd, close);
        }
      }
    }
    const primarySeries = historyBySym.get(group.symbol);
    if (primarySeries) {
      for (const [ymd, close] of primarySeries.entries()) {
        seriesByYmd.set(ymd, close);
      }
    }

    const searchStart = shiftYmd(group.splitYmd, -35);
    const searchEnd = shiftYmd(group.splitYmd, 35);
    const sortedSeries = Array.from(seriesByYmd.entries())
      .filter(([ymd, close]) => ymd >= searchStart && ymd <= searchEnd && close > 0)
      .sort(([a], [b]) => a.localeCompare(b));

    if (sortedSeries.length < 2) continue;

    // Step 1: Detect actual Ex-Date step-drop in StockHistory within [-21, +14] days
    const stepWindowStart = shiftYmd(group.splitYmd, -21);
    const stepWindowEnd = shiftYmd(group.splitYmd, 14);
    let bestDrop: { ymd: string; dist: number; dayGapFromTx: number } | null = null;

    for (let i = 1; i < sortedSeries.length; i++) {
      const [, prevClose] = sortedSeries[i - 1];
      const [currYmd, currClose] = sortedSeries[i];
      if (currYmd < stepWindowStart || currYmd > stepWindowEnd) continue;

      const stepRatio = prevClose / currClose;
      if (!isRatioCloserToTarget(stepRatio, group.combinedRatio)) continue;

      const dist = Math.abs(Math.log(stepRatio / group.combinedRatio));
      const dayGapFromTx = Math.abs(
        Date.parse(`${currYmd}T00:00:00Z`) - Date.parse(`${group.splitYmd}T00:00:00Z`)
      );
      if (
        !bestDrop ||
        dist < bestDrop.dist - 0.05 ||
        (Math.abs(dist - bestDrop.dist) <= 0.05 && dayGapFromTx < bestDrop.dayGapFromTx)
      ) {
        bestDrop = { ymd: currYmd, dist, dayGapFromTx };
      }
    }

    if (bestDrop) {
      if (bestDrop.ymd < group.splitYmd) {
        // Ex-date price drop occurred BEFORE tx.ymd (e.g. bonus recorded on Allotment Date):
        // leave < exDropYmd raw, scale only [exDropYmd, splitYmd) up to match pre-split qty.
        addAdjustment(group.symbol, {
          splitYmd: group.splitYmd,
          fromYmd: bestDrop.ymd,
          toYmd: group.splitYmd,
          factor: group.combinedRatio,
        });
      } else if (bestDrop.ymd > group.splitYmd) {
        // Ex-date price drop occurred AFTER tx.ymd: scale [splitYmd, exDropYmd) down.
        addAdjustment(group.symbol, {
          splitYmd: group.splitYmd,
          fromYmd: group.splitYmd,
          toYmd: bestDrop.ymd,
          factor: 1 / group.combinedRatio,
        });
      }
      // If bestDrop.ymd === group.splitYmd: StockHistory is raw on both sides -> no adjustment!
      continue;
    }

    // Step 2: No consecutive step-drop found -> check boundary prices across splitYmd
    const preBefore = sortedSeries.filter(([ymd]) => ymd < group.splitYmd);
    const postAfter = sortedSeries.filter(([ymd]) => ymd >= group.splitYmd);
    if (preBefore.length > 0 && postAfter.length > 0) {
      const preSplitPrice = preBefore[preBefore.length - 1][1];
      const postSplitPrice = postAfter[0][1];
      const priceRatio = preSplitPrice / postSplitPrice;
      if (!isRatioCloserToTarget(priceRatio, group.combinedRatio)) {
        addAdjustment(group.symbol, {
          splitYmd: group.splitYmd,
          fromYmd: '0000-00-00',
          toYmd: group.splitYmd,
          factor: group.combinedRatio,
        });
      }
    }
  }

  const priceMap = new Map<string, Map<string, number>>();
  for (const h of stockHistory) {
    const dKey = h.date.toISOString().slice(0, 10);
    if (!priceMap.has(dKey)) priceMap.set(dKey, new Map());

    let adjustedPrice = h.close;
    const upperSym = h.symbol.toUpperCase();
    const appliedSplits = new Set<string>();

    const adjustments = splitAdjustmentMap.get(upperSym);
    if (adjustments) {
      for (const adj of adjustments) {
        if (dKey >= adj.fromYmd && dKey < adj.toYmd && !appliedSplits.has(adj.splitYmd)) {
          adjustedPrice *= adj.factor;
          appliedSplits.add(adj.splitYmd);
        }
      }
    }

    for (const alias of aliasMap.get(upperSym) ?? []) {
      const aliasAdjs = splitAdjustmentMap.get(alias.toUpperCase());
      if (aliasAdjs) {
        for (const adj of aliasAdjs) {
          if (dKey >= adj.fromYmd && dKey < adj.toYmd && !appliedSplits.has(adj.splitYmd)) {
            adjustedPrice *= adj.factor;
            appliedSplits.add(adj.splitYmd);
          }
        }
      }
    }

    priceMap.get(dKey)!.set(h.symbol, adjustedPrice);
  }

  return priceMap;
}

export function classifyActivity(
  periodKey: ContributorPeriodKey,
  startQty: number,
  endQty: number,
  flow: PeriodFlowEntry | undefined
): StockPeriodActivity {
  const hasStart = startQty > 0.001;
  const hasEnd = endQty > 0.001;
  const bought = (flow?.buysQty ?? 0) > 0.001;
  const sold = (flow?.sellsQty ?? 0) > 0.001;

  if (periodKey === 'ALL') {
    return hasEnd ? 'HELD' : 'EXITED';
  }

  if (hasStart && !hasEnd) return 'EXITED';
  if (!hasStart && !hasEnd) return 'ROUND_TRIP';
  if (!hasStart && hasEnd) return 'NEW';

  if (bought && sold) {
    const splitAdjustedStart = startQty * (flow?.splitFactor ?? 1);
    return endQty >= splitAdjustedStart - 0.001 ? 'ADDED' : 'TRIMMED';
  }
  if (bought) return 'ADDED';
  if (sold) return 'TRIMMED';
  return 'HELD';
}

export function createEmptyContributorsResponse(
  ctx: ContributorMarketContext
): PeriodContributorsResponse {
  const windows = buildPeriodWindows(ctx.todayYmd, ctx.effectiveEndYmd, null);
  const periods = {} as Record<ContributorPeriodKey, PeriodContributorData>;

  for (const w of windows) {
    periods[w.key] = {
      period: w.key,
      label: w.label,
      startDate: w.startYmd,
      endDate: w.endYmd,
      baselineDate: w.baselineCutoffYmd,
      hasData: false,
      totalPnl: 0,
      totalGains: 0,
      totalLosses: 0,
      baselinePortfolioValue: 0,
      endPortfolioValue: 0,
      totalBuys: 0,
      totalSells: 0,
      gainersCount: 0,
      losersCount: 0,
      contributors: [],
    };
  }

  return {
    isLive: ctx.isLive,
    marketStatus: ctx.marketStatus,
    effectiveEndDate: ctx.effectiveEndYmd,
    lastUpdated: new Date().toISOString(),
    periods,
  };
}

/**
 * Pure chronological computation of per-stock P&L contributions across all 7 periods.
 */
export function computePeriodContributorsFromData(
  input: ContributorComputationInput
): PeriodContributorsResponse {
  const {
    ctx,
    transactions,
    symbolMappings,
    stockHistory,
    fallbackPriceMap,
    livePriceMap,
    sectorMap,
    amfiMap,
    historyLookbackYmd,
  } = input;

  if (transactions.length === 0) {
    return createEmptyContributorsResponse(ctx);
  }

  const firstTxYmd = transactions[0].ymd;
  const windows = buildPeriodWindows(ctx.todayYmd, ctx.effectiveEndYmd, firstTxYmd);
  const aliasMap = buildAliasMap(symbolMappings);

  const maxProcessYmd = ctx.effectiveEndYmd;
  const recentSplits = transactions.filter(
    (tx) =>
      (tx.type === 'SPLIT' || tx.type === 'BONUS') &&
      tx.ymd >= historyLookbackYmd &&
      tx.ymd <= maxProcessYmd
  );
  const priceMap = buildSplitAdjustedPriceMap(stockHistory, recentSplits, aliasMap);

  const renameMap = new Map<string, string>();
  const resolveCanonicalSymbol = (sym: string): string => {
    let cur = sym;
    const seen = new Set<string>();
    while (renameMap.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = renameMap.get(cur)!;
    }
    return cur;
  };

  const txByDate = new Map<string, ResolvedTx[]>();
  const allDatesSet = new Set<string>();

  for (const tx of transactions) {
    if (tx.ymd > maxProcessYmd) continue;
    if (tx.type === 'SYMBOL_CHANGE' && tx.newSymbol && tx.symbol !== tx.newSymbol) {
      renameMap.set(tx.symbol, tx.newSymbol);
    }
    allDatesSet.add(tx.ymd);
    const list = txByDate.get(tx.ymd);
    if (list) list.push(tx);
    else txByDate.set(tx.ymd, [tx]);
  }
  for (const list of txByDate.values()) {
    if (list.length > 1) {
      list.sort((a, b) => txTypePriority(a.type) - txTypePriority(b.type));
    }
  }
  for (const dKey of priceMap.keys()) {
    if (dKey <= maxProcessYmd) {
      allDatesSet.add(dKey);
    }
  }

  const sortedDates = Array.from(allDatesSet).sort();

  const engine = new PortfolioEngine();
  const lastKnownPrices = new Map<string, number>(fallbackPriceMap);
  // Propagate fallback prices across aliases
  for (const [sym, price] of fallbackPriceMap.entries()) {
    for (const alias of aliasMap.get(sym.toUpperCase()) ?? []) {
      if (!lastKnownPrices.has(alias)) {
        lastKnownPrices.set(alias, price);
      }
    }
  }

  const baselines = new Map<ContributorPeriodKey, Map<string, BaselineEntry>>();
  const baselineActualDate = new Map<ContributorPeriodKey, string | null>();
  const periodFlows = new Map<ContributorPeriodKey, Map<string, PeriodFlowEntry>>();

  for (const w of windows) {
    periodFlows.set(w.key, new Map());
    if (w.baselineCutoffYmd === null) {
      baselines.set(w.key, new Map());
      baselineActualDate.set(w.key, null);
    }
  }

  const captureBaseline = (periodKey: ContributorPeriodKey, lastSeenDate: string | null) => {
    const snap = new Map<string, BaselineEntry>();
    for (const [sym, h] of engine.holdings.entries()) {
      if (h.qty <= 0.001) continue;
      const avgCost = h.qty > 0 ? h.invested / h.qty : 0;
      const price = lastKnownPrices.get(sym) ?? avgCost;
      snap.set(sym, {
        qty: h.qty,
        price,
        value: h.qty * price,
      });
    }
    baselines.set(periodKey, snap);
    baselineActualDate.set(periodKey, lastSeenDate);
  };

  let lastProcessedPriceDate: string | null = null;

  for (const dKey of sortedDates) {
    for (const w of windows) {
      if (w.baselineCutoffYmd !== null && !baselines.has(w.key) && dKey > w.baselineCutoffYmd) {
        captureBaseline(w.key, lastProcessedPriceDate);
      }
    }

    const dayTxs = txByDate.get(dKey) ?? [];
    for (const tx of dayTxs) {
      if (tx.price > 0 && !lastKnownPrices.has(tx.symbol)) {
        lastKnownPrices.set(tx.symbol, tx.price);
      }

      if (tx.type === 'SYMBOL_CHANGE' && (!tx.newSymbol || tx.symbol === tx.newSymbol)) {
        continue;
      }

      engine.processTransaction({
        symbol: tx.symbol,
        type: tx.type,
        quantity: tx.quantity,
        price: tx.price,
        date: tx.date,
        splitRatio: tx.splitRatio,
        newSymbol: tx.newSymbol,
      });

      for (const w of windows) {
        if (dKey >= w.startYmd && dKey <= w.endYmd) {
          const flowsMap = periodFlows.get(w.key)!;
          if (tx.type === 'BUY' || tx.type === 'SELL') {
            const entry = flowsMap.get(tx.symbol) ?? {
              buysValue: 0,
              buysQty: 0,
              sellsValue: 0,
              sellsQty: 0,
              splitFactor: 1,
            };
            const tradeVal = tx.quantity * tx.price;
            if (tx.type === 'BUY') {
              entry.buysValue += tradeVal;
              entry.buysQty += tx.quantity;
            } else {
              entry.sellsValue += tradeVal;
              entry.sellsQty += tx.quantity;
            }
            flowsMap.set(tx.symbol, entry);
          } else if ((tx.type === 'SPLIT' || tx.type === 'BONUS') && tx.splitRatio && tx.splitRatio > 0) {
            const entry = flowsMap.get(tx.symbol) ?? {
              buysValue: 0,
              buysQty: 0,
              sellsValue: 0,
              sellsQty: 0,
              splitFactor: 1,
            };
            entry.splitFactor *= tx.splitRatio;
            flowsMap.set(tx.symbol, entry);
          }
        }
      }
    }

    const dayPrices = priceMap.get(dKey);
    if (dayPrices && dayPrices.size > 0) {
      lastProcessedPriceDate = dKey;
      for (const [sym, price] of dayPrices.entries()) {
        lastKnownPrices.set(sym, price);
        for (const alias of aliasMap.get(sym) ?? []) {
          if (!dayPrices.has(alias)) {
            lastKnownPrices.set(alias, price);
          }
        }
      }
    }
  }

  for (const w of windows) {
    if (w.baselineCutoffYmd !== null && !baselines.has(w.key)) {
      captureBaseline(w.key, lastProcessedPriceDate);
    }
  }

  const activeEndHoldings = new Map<string, { qty: number; invested: number }>();
  for (const [sym, h] of engine.holdings.entries()) {
    if (h.qty > 0.001) {
      activeEndHoldings.set(sym, { qty: h.qty, invested: h.invested });
    }
  }

  const endPrices = new Map<string, number>(lastKnownPrices);
  for (const [sym, livePrice] of livePriceMap.entries()) {
    endPrices.set(sym, livePrice);
  }

  const periods = {} as Record<ContributorPeriodKey, PeriodContributorData>;

  for (const w of windows) {
    const startMap = baselines.get(w.key) ?? new Map<string, BaselineEntry>();
    const flowMap = periodFlows.get(w.key) ?? new Map<string, PeriodFlowEntry>();

    const periodHasActiveWindow = w.startYmd <= w.endYmd || flowMap.size > 0;
    if (!periodHasActiveWindow) {
      periods[w.key] = {
        period: w.key,
        label: w.label,
        startDate: w.startYmd,
        endDate: w.endYmd,
        baselineDate: baselineActualDate.get(w.key) ?? null,
        hasData: false,
        totalPnl: 0,
        totalGains: 0,
        totalLosses: 0,
        baselinePortfolioValue: 0,
        endPortfolioValue: 0,
        totalBuys: 0,
        totalSells: 0,
        gainersCount: 0,
        losersCount: 0,
        contributors: [],
      };
      continue;
    }

    // Merge startMap and flowMap across SYMBOL_CHANGE renames into canonical current symbols
    const canonicalStartMap = new Map<string, BaselineEntry>();
    for (const [sym, entry] of startMap.entries()) {
      const cSym = resolveCanonicalSymbol(sym);
      const existing = canonicalStartMap.get(cSym);
      if (existing) {
        const totalQty = existing.qty + entry.qty;
        const totalVal = existing.value + entry.value;
        canonicalStartMap.set(cSym, {
          qty: totalQty,
          value: totalVal,
          price: totalQty > 0 ? totalVal / totalQty : entry.price,
        });
      } else {
        canonicalStartMap.set(cSym, entry);
      }
    }

    const canonicalFlowMap = new Map<string, PeriodFlowEntry>();
    for (const [sym, entry] of flowMap.entries()) {
      const cSym = resolveCanonicalSymbol(sym);
      const existing = canonicalFlowMap.get(cSym);
      if (existing) {
        canonicalFlowMap.set(cSym, {
          buysValue: existing.buysValue + entry.buysValue,
          buysQty: existing.buysQty + entry.buysQty,
          sellsValue: existing.sellsValue + entry.sellsValue,
          sellsQty: existing.sellsQty + entry.sellsQty,
          splitFactor: existing.splitFactor * entry.splitFactor,
        });
      } else {
        canonicalFlowMap.set(cSym, entry);
      }
    }

    const periodSymbols = new Set<string>([
      ...canonicalStartMap.keys(),
      ...canonicalFlowMap.keys(),
      ...activeEndHoldings.keys(),
    ]);

    let baselinePortfolioValue = 0;
    for (const b of canonicalStartMap.values()) {
      baselinePortfolioValue += b.value;
    }

    const rawEntries: {
      symbol: string;
      startQty: number;
      endQty: number;
      startValue: number;
      endValue: number;
      buysValue: number;
      sellsValue: number;
      pnl: number;
      capitalAtRisk: number;
      currentPrice: number;
      activity: StockPeriodActivity;
    }[] = [];

    let totalCapitalAtRisk = 0;
    let totalPnl = 0;
    let totalGains = 0;
    let totalLosses = 0;
    let endPortfolioValue = 0;
    let totalBuys = 0;
    let totalSells = 0;

    for (const symbol of periodSymbols) {
      const base = canonicalStartMap.get(symbol);
      const flow = canonicalFlowMap.get(symbol);
      const endHolding = activeEndHoldings.get(symbol);

      const startQty = base?.qty ?? 0;
      const startValue = base?.value ?? 0;
      const buysValue = flow?.buysValue ?? 0;
      const sellsValue = flow?.sellsValue ?? 0;
      const endQty = endHolding?.qty ?? 0;
      const avgEndCost = endHolding && endHolding.qty > 0 ? endHolding.invested / endHolding.qty : 0;
      const currentPrice = endPrices.get(symbol) ?? avgEndCost;
      const endValue = endQty > 0.001 ? endQty * currentPrice : 0;

      if (startQty <= 0.001 && endQty <= 0.001 && buysValue <= 0 && sellsValue <= 0) {
        continue;
      }

      const pnl = endValue - startValue + sellsValue - buysValue;
      const capitalAtRisk = startValue + buysValue;
      const activity = classifyActivity(w.key, startQty, endQty, flow);

      totalCapitalAtRisk += capitalAtRisk;
      totalPnl += pnl;
      if (pnl > 0.005) totalGains += pnl;
      else if (pnl < -0.005) totalLosses += pnl;
      endPortfolioValue += endValue;
      totalBuys += buysValue;
      totalSells += sellsValue;

      rawEntries.push({
        symbol,
        startQty,
        endQty,
        startValue,
        endValue,
        buysValue,
        sellsValue,
        pnl,
        capitalAtRisk,
        currentPrice,
        activity,
      });
    }

    const impactDenominator = baselinePortfolioValue > 0 ? baselinePortfolioValue : totalCapitalAtRisk;

    const contributors: PeriodStockContributor[] = rawEntries
      .map((item) => ({
        symbol: item.symbol,
        sector: sectorMap.get(item.symbol),
        marketCapCategory: amfiMap.get(item.symbol) || 'Small',
        pnl: round2(item.pnl),
        capitalAtRisk: round2(item.capitalAtRisk),
        returnPct: item.capitalAtRisk > 0 ? round2((item.pnl / item.capitalAtRisk) * 100) : 0,
        portfolioImpactPct: impactDenominator > 0 ? round2((item.pnl / impactDenominator) * 100) : 0,
        startQty: round2(item.startQty),
        endQty: round2(item.endQty),
        startValue: round2(item.startValue),
        endValue: round2(item.endValue),
        buysValue: round2(item.buysValue),
        sellsValue: round2(item.sellsValue),
        currentPrice: round2(item.currentPrice),
        activity: item.activity,
        status: (item.endQty > 0.001 ? 'HELD' : 'EXITED') as 'HELD' | 'EXITED',
      }))
      .sort((a, b) => b.pnl - a.pnl);

    const gainersCount = contributors.filter((c) => c.pnl > 0.005).length;
    const losersCount = contributors.filter((c) => c.pnl < -0.005).length;

    periods[w.key] = {
      period: w.key,
      label: w.label,
      startDate: w.startYmd,
      endDate: w.endYmd,
      baselineDate: baselineActualDate.get(w.key) ?? null,
      hasData: contributors.length > 0,
      totalPnl: round2(totalPnl),
      totalGains: round2(totalGains),
      totalLosses: round2(totalLosses),
      baselinePortfolioValue: round2(baselinePortfolioValue),
      endPortfolioValue: round2(endPortfolioValue),
      totalBuys: round2(totalBuys),
      totalSells: round2(totalSells),
      gainersCount,
      losersCount,
      contributors,
    };
  }

  return {
    isLive: ctx.isLive,
    marketStatus: ctx.marketStatus,
    effectiveEndDate: ctx.effectiveEndYmd,
    lastUpdated: new Date().toISOString(),
    periods,
  };
}

export function resolveTransactionYmd(date: Date): string {
  return todayISTYmd(date);
}
