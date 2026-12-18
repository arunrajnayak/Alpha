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

/**
 * Unadjusts split-adjusted StockHistory prices before SPLIT/BONUS dates so
 * historical closing prices align with PortfolioEngine's point-in-time quantities.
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
    if ((split.type !== 'SPLIT' && split.type !== 'BONUS') || !split.splitRatio || split.splitRatio <= 1) {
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

  const splitAdjustmentMap = new Map<string, { splitYmd: string; factor: number }[]>();

  for (const group of groupedActions.values()) {
    const candidateSymbols = new Set<string>([group.symbol]);
    for (const alias of aliasMap.get(group.symbol) ?? []) {
      candidateSymbols.add(alias.toUpperCase());
    }

    const windowStart = shiftYmd(group.splitYmd, -7);
    const windowEnd = shiftYmd(group.splitYmd, 7);

    const pricesAroundSplit = stockHistory
      .filter((h) => {
        const hYmd = h.date.toISOString().slice(0, 10);
        return (
          candidateSymbols.has(h.symbol.toUpperCase()) &&
          hYmd >= windowStart &&
          hYmd <= windowEnd
        );
      })
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const preBefore = pricesAroundSplit.filter((p) => p.date.toISOString().slice(0, 10) < group.splitYmd);
    const postAfter = pricesAroundSplit.filter((p) => p.date.toISOString().slice(0, 10) >= group.splitYmd);

    let isAdjusted = true;
    if (preBefore.length > 0 && postAfter.length > 0) {
      const preSplitPrice = preBefore[preBefore.length - 1].close;
      const postSplitPrice = postAfter[0].close;
      const priceRatio = postSplitPrice > 0 ? preSplitPrice / postSplitPrice : 0;
      if (Math.abs(priceRatio - group.combinedRatio) < 0.5) {
        isAdjusted = false;
      }
    } else if (postAfter.length === 0) {
      isAdjusted = false;
    }

    if (isAdjusted) {
      if (!splitAdjustmentMap.has(group.symbol)) {
        splitAdjustmentMap.set(group.symbol, []);
      }
      splitAdjustmentMap.get(group.symbol)!.push({
        splitYmd: group.splitYmd,
        factor: group.combinedRatio,
      });
    }
  }

  const priceMap = new Map<string, Map<string, number>>();
  for (const h of stockHistory) {
    const dKey = h.date.toISOString().slice(0, 10);
    if (!priceMap.has(dKey)) priceMap.set(dKey, new Map());

    let adjustedPrice = h.close;
    const upperSym = h.symbol.toUpperCase();
    const adjustments = splitAdjustmentMap.get(upperSym);
    if (adjustments) {
      for (const adj of adjustments) {
        if (dKey < adj.splitYmd) {
          adjustedPrice *= adj.factor;
        }
      }
    }

    for (const alias of aliasMap.get(upperSym) ?? []) {
      const aliasAdjs = splitAdjustmentMap.get(alias.toUpperCase());
      if (aliasAdjs) {
        for (const adj of aliasAdjs) {
          if (dKey < adj.splitYmd) {
            adjustedPrice *= adj.factor;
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

  const recentSplits = transactions.filter(
    (tx) => (tx.type === 'SPLIT' || tx.type === 'BONUS') && tx.ymd >= historyLookbackYmd
  );
  const priceMap = buildSplitAdjustedPriceMap(stockHistory, recentSplits, aliasMap);

  const txByDate = new Map<string, ResolvedTx[]>();
  const allDatesSet = new Set<string>();
  const maxProcessYmd = ctx.effectiveEndYmd;

  for (const tx of transactions) {
    if (tx.ymd > maxProcessYmd) continue;
    allDatesSet.add(tx.ymd);
    const list = txByDate.get(tx.ymd);
    if (list) list.push(tx);
    else txByDate.set(tx.ymd, [tx]);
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

    const periodSymbols = new Set<string>([
      ...startMap.keys(),
      ...flowMap.keys(),
      ...activeEndHoldings.keys(),
    ]);

    let baselinePortfolioValue = 0;
    for (const b of startMap.values()) {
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
      const base = startMap.get(symbol);
      const flow = flowMap.get(symbol);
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
