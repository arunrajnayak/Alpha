/**
 * Momentum Strategy Backtest Engine
 * Pure JS — no React, no DOM dependencies.
 * Optimized with prefix-sum moving averages and rolling Sharpe computation.
 */

// ── Helpers ──────────────────────────────────────────

export function computeReturns(closes) {
  const ret = [];
  for (let i = 1; i < closes.length; i++) {
    ret.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }
  return ret;
}

export function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

export function std(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / (arr.length - 1));
}

export function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function sharpeRatio(returns) {
  if (returns.length < 20) return -Infinity;
  const m = mean(returns);
  const s = std(returns);
  if (s === 0) return 0;
  return (m * 252) / (s * Math.sqrt(252));
}

/**
 * Build prefix-sum array for O(1) moving average queries.
 * prefixSum[i] = sum of candles[0..i-1].close
 * MA(idx, period) = (prefixSum[idx+1] - prefixSum[idx-period+1]) / period
 */
function buildPrefixSums(candles) {
  const ps = new Float64Array(candles.length + 1);
  for (let i = 0; i < candles.length; i++) {
    ps[i + 1] = ps[i] + candles[i].close;
  }
  return ps;
}

function movingAverageFromPrefix(prefixSums, idx, period) {
  if (idx < period - 1) return null;
  return (prefixSums[idx + 1] - prefixSums[idx - period + 1]) / period;
}

// Fallback for cases where prefix sums aren't pre-built (e.g., index candles)
export function movingAverage(candles, idx, period) {
  if (idx < period - 1) return null;
  let sum = 0;
  for (let i = idx - period + 1; i <= idx; i++) sum += candles[i].close;
  return sum / period;
}

export function findDateIndex(candles, date) {
  for (let i = candles.length - 1; i >= 0; i--) {
    if (candles[i].date <= date) return i;
  }
  return -1;
}

// ── Stock Scoring ────────────────────────────────────

export function scoreStock(candles, dateIdx, params, prefixSums) {
  const { skipMonths, athRecencyMonths, athProximityPct } = params;
  const skipDays = skipMonths * 21;
  const effectiveIdx = dateIdx - skipDays;
  if (effectiveIdx < 252) return null;

  const currentClose = candles[dateIdx].close;

  // 200 DMA filter using prefix sums (O(1))
  const dma200 = prefixSums
    ? movingAverageFromPrefix(prefixSums, dateIdx, 200)
    : movingAverage(candles, dateIdx, 200);
  if (dma200 === null || currentClose < dma200) return null;

  // Price filter
  if (currentClose < 50) return null;

  // All-time high (full history up to dateIdx)
  let ath = 0, athIdx = 0;
  for (let i = 0; i <= dateIdx; i++) {
    if (candles[i].high > ath) { ath = candles[i].high; athIdx = i; }
  }

  // ATH proximity
  const proximity = currentClose / ath;
  if (proximity < (1 - athProximityPct / 100)) return null;

  // Volume filter: 6-month median turnover > threshold
  const vol6m = [];
  const lookback126 = Math.max(0, dateIdx - 125);
  for (let i = lookback126; i <= dateIdx; i++) {
    vol6m.push(candles[i].close * candles[i].volume);
  }
  const medianTurnover = median(vol6m);
  if (medianTurnover < params.volumeThresholdCr * 1e7) return null;

  // Sharpe ratios (with skip-month)
  const getCloses = (start, end) => {
    const c = [];
    for (let i = start; i <= end; i++) c.push(candles[i].close);
    return c;
  };

  // 12m and 6m: no skip (use full data up to dateIdx)
  const sharpe12 = sharpeRatio(computeReturns(getCloses(Math.max(0, dateIdx - 251), dateIdx)));
  const sharpe6 = sharpeRatio(computeReturns(getCloses(Math.max(0, dateIdx - 125), dateIdx)));
  // 3m: with skip (most recent month removed to avoid mean-reversion noise)
  const sharpe3 = sharpeRatio(computeReturns(getCloses(Math.max(0, effectiveIdx - 62), effectiveIdx)));

  if (!isFinite(sharpe12) || !isFinite(sharpe6) || !isFinite(sharpe3)) return null;

  const avgSharpe = (sharpe12 + sharpe6 + sharpe3) / 3;
  const composite = params.sharpeWeight * avgSharpe + params.proximityWeight * proximity;

  return { sharpe12, sharpe6, sharpe3, avgSharpe, proximity, composite, medianTurnover };
}

// ── Backtest Engine ──────────────────────────────────

export function runBacktest(stockData, indexCandles, params, onProgress) {
  const {
    portfolioSize, exitRankMultiplier, initialCapital,
    txnCostPct, cashCallMA, cashCallEnabled,
  } = params;

  const exitRank = portfolioSize * exitRankMultiplier;

  // Build date union from all stocks
  const allDatesSet = new Set();
  Object.values(stockData).forEach(c => c.forEach(d => allDatesSet.add(d.date)));
  const allDates = [...allDatesSet].sort();

  // Identify weekly rebalance dates
  const rebalanceDates = new Set();
  let prevWeek = -1;
  for (let i = 0; i < allDates.length; i++) {
    const d = new Date(allDates[i]);
    const week = Math.floor(d.getTime() / (7 * 86400000));
    if (week !== prevWeek && i > 0) rebalanceDates.add(allDates[i - 1]);
    prevWeek = week;
  }
  rebalanceDates.add(allDates[allDates.length - 1]);

  // Pre-index candle data + build prefix sums for O(1) moving averages
  const stockIdx = {};
  Object.keys(stockData).forEach(sym => {
    const candles = stockData[sym];
    const map = {};
    candles.forEach((c, i) => { map[c.date] = i; });
    stockIdx[sym] = {
      candles,
      dateMap: map,
      prefixSums: buildPrefixSums(candles),
    };
  });

  let indexDateMap = {};
  if (indexCandles) {
    indexCandles.forEach((c, i) => { indexDateMap[c.date] = i; });
  }

  let cash = initialCapital;
  let holdings = {};
  let inCash = false;
  const equityCurve = [];
  const trades = [];
  const weeklyReturns = [];
  let prevValue = initialCapital;
  let rebalCount = 0;
  const totalRebals = rebalanceDates.size;

  const startIdx = Math.min(300, Math.floor(allDates.length * 0.15));

  for (let di = startIdx; di < allDates.length; di++) {
    const date = allDates[di];

    // Portfolio value
    let portfolioValue = cash;
    for (const [sym, h] of Object.entries(holdings)) {
      const si = stockIdx[sym];
      const ci = si?.dateMap[date];
      const price = ci !== undefined ? si.candles[ci].close : h.entryPrice;
      portfolioValue += h.shares * price;
    }

    equityCurve.push({ date, value: portfolioValue });

    if (rebalanceDates.has(date)) {
      rebalCount++;
      if (onProgress && rebalCount % 10 === 0) {
        onProgress(Math.round((rebalCount / totalRebals) * 100));
      }

      // Cash call check (only if enabled)
      if (cashCallEnabled && indexCandles && indexCandles.length > 0) {
        const idxI = indexDateMap[date];
        if (idxI !== undefined && idxI >= cashCallMA) {
          const idxMA = movingAverage(indexCandles, idxI, cashCallMA);
          const idxClose = indexCandles[idxI].close;
          const shouldBeCash = idxClose < idxMA;

          if (shouldBeCash && !inCash) {
            for (const [sym, h] of Object.entries(holdings)) {
              const si = stockIdx[sym];
              const ci = si?.dateMap[date];
              const price = ci !== undefined ? si.candles[ci].close : h.entryPrice;
              const proceeds = h.shares * price * (1 - txnCostPct / 100);
              cash += proceeds;
              trades.push({ date, symbol: sym, action: "SELL", shares: h.shares, price, reason: "CASH_CALL" });
            }
            holdings = {};
            inCash = true;
            weeklyReturns.push((portfolioValue - prevValue) / prevValue);
            prevValue = portfolioValue;
            continue;
          }
          if (!shouldBeCash && inCash) {
            inCash = false;
          }
          if (inCash) {
            weeklyReturns.push((portfolioValue - prevValue) / prevValue);
            prevValue = portfolioValue;
            continue;
          }
        }
      }

      // Score and rank stocks (using prefix sums for fast MA)
      const scores = [];
      for (const [sym, si] of Object.entries(stockIdx)) {
        const ci = si.dateMap[date];
        if (ci === undefined) continue;
        const result = scoreStock(si.candles, ci, params, si.prefixSums);
        if (result) scores.push({ symbol: sym, ...result });
      }
      scores.sort((a, b) => b.composite - a.composite);
      scores.forEach((s, i) => { s.rank = i + 1; });

      const scoreMap = {};
      scores.forEach(s => { scoreMap[s.symbol] = s; });

      // OR rescue logic: held stocks that dropped out of scoreMap may be rescued
      // if they still pass EITHER (above 200DMA) OR (within exitAthProximityPct of ATH)
      const exitAthPct = params.exitAthProximityPct ?? params.athProximityPct;
      const exitScoreMap = { ...scoreMap };
      for (const sym of Object.keys(holdings)) {
        if (!scoreMap[sym]) {
          const si = stockIdx[sym];
          const ci = si?.dateMap[date];
          if (ci === undefined) continue;
          const candles = si.candles;
          const price = candles[ci].close;
          const dma200 = movingAverageFromPrefix(si.prefixSums, ci, 200);
          const aboveDma = dma200 !== null && price >= dma200;
          // ATH exit: full history up to ci
          let athExit = 0;
          for (let i = 0; i <= ci; i++) if (candles[i].high > athExit) athExit = candles[i].high;
          const withinExitAth = athExit > 0 && (price / athExit) >= (1 - exitAthPct / 100);
          if (aboveDma || withinExitAth) exitScoreMap[sym] = { rank: exitRank, composite: 0 };
        }
      }

      // Exit stocks below exit rank (respecting min hold period)
      const minHoldDays = (params.minHoldWeeks ?? 2) * 7;
      const toSell = [];
      for (const sym of Object.keys(holdings)) {
        const s = exitScoreMap[sym];
        if (!s || s.rank > exitRank) {
          const entryDate = new Date(holdings[sym].entryDate);
          const currDate = new Date(date);
          if ((currDate - entryDate) < minHoldDays * 86400000) continue;
          toSell.push(sym);
        }
      }
      for (const sym of toSell) {
        const h = holdings[sym];
        const si = stockIdx[sym];
        const ci = si?.dateMap[date];
        const price = ci !== undefined ? si.candles[ci].close : h.entryPrice;
        cash += h.shares * price * (1 - txnCostPct / 100);
        trades.push({ date, symbol: sym, action: "SELL", shares: h.shares, price, reason: scoreMap[sym] ? `RANK_${scoreMap[sym].rank}` : "DROPPED" });
        delete holdings[sym];
      }

      // Buy new stocks to fill portfolio
      const currentSize = Object.keys(holdings).length;
      let slotsAvailable = portfolioSize - currentSize;

      if (slotsAvailable > 0) {
        let currentPortValue = cash;
        for (const [sym, h] of Object.entries(holdings)) {
          const si = stockIdx[sym];
          const ci = si?.dateMap[date];
          const price = ci !== undefined ? si.candles[ci].close : h.entryPrice;
          currentPortValue += h.shares * price;
        }

        const targetPerStock = currentPortValue / portfolioSize;

        for (const s of scores) {
          if (slotsAvailable <= 0) break;
          if (holdings[s.symbol]) continue;

          const si = stockIdx[s.symbol];
          const ci = si?.dateMap[date];
          if (ci === undefined) continue;
          const price = si.candles[ci].close;
          const shares = Math.floor(targetPerStock / price);
          if (shares <= 0) continue;

          const cost = shares * price * (1 + txnCostPct / 100);
          if (cost > cash) continue;

          cash -= cost;
          holdings[s.symbol] = { shares, entryPrice: price, entryDate: date };
          trades.push({ date, symbol: s.symbol, action: "BUY", shares, price, reason: `RANK_${s.rank}` });
          slotsAvailable--;
        }
      }
    }

    // Track weekly returns
    if (rebalanceDates.has(date)) {
      weeklyReturns.push((portfolioValue - prevValue) / prevValue);
      prevValue = portfolioValue;
    }
  }

  // Trim equity curve: skip the flat warm-up period where portfolio = initial capital
  // Find first point where value deviates from initial capital (first trade happened)
  let activeStartIdx = 0;
  for (let i = 0; i < equityCurve.length; i++) {
    if (Math.abs(equityCurve[i].value - initialCapital) > initialCapital * 0.001) {
      activeStartIdx = Math.max(0, i - 1); // keep one point before first trade
      break;
    }
  }
  const activeEquityCurve = equityCurve.slice(activeStartIdx);

  // Compute metrics from active period only
  const startValue = activeEquityCurve[0]?.value || initialCapital;
  const endValue = activeEquityCurve[activeEquityCurve.length - 1]?.value || initialCapital;
  const activeDays = activeEquityCurve.length;
  const years = activeDays / 252;
  const cagr = (Math.pow(endValue / startValue, 1 / years) - 1) * 100;

  let maxDD = 0, peak = 0;
  const drawdownCurve = [];
  for (const p of activeEquityCurve) {
    peak = Math.max(peak, p.value);
    const dd = ((p.value - peak) / peak) * 100;
    maxDD = Math.min(maxDD, dd);
    drawdownCurve.push({ date: p.date, drawdown: dd });
  }

  const avgWeeklyReturn = mean(weeklyReturns);
  const stdWeeklyReturn = std(weeklyReturns);
  const annualizedSharpe = stdWeeklyReturn > 0 ? (avgWeeklyReturn * 52) / (stdWeeklyReturn * Math.sqrt(52)) : 0;

  const buyTrades = trades.filter(t => t.action === "BUY");
  const sellTrades = trades.filter(t => t.action === "SELL");
  let wins = 0;
  for (const st of sellTrades) {
    const bt = [...buyTrades].reverse().find(b => b.symbol === st.symbol && b.date < st.date);
    if (bt && st.price > bt.price) wins++;
  }

  // Monthly returns
  const monthlyReturns = [];
  let prevMonthValue = startValue;
  let prevMonth = "";
  for (const p of activeEquityCurve) {
    const m = p.date.slice(0, 7);
    if (m !== prevMonth && prevMonth) {
      const ret = ((p.value - prevMonthValue) / prevMonthValue) * 100;
      monthlyReturns.push({ month: prevMonth, return: ret });
      prevMonthValue = p.value;
    }
    prevMonth = m;
  }

  // Yearly returns breakdown
  const yearlyReturns = [];
  let prevYearValue = startValue;
  let prevYear = "";
  for (const p of activeEquityCurve) {
    const y = p.date.slice(0, 4);
    if (y !== prevYear && prevYear) {
      const ret = ((p.value - prevYearValue) / prevYearValue) * 100;
      yearlyReturns.push({
        year: prevYear,
        return: ret,
        startValue: prevYearValue,
        endValue: p.value,
      });
      prevYearValue = p.value;
    }
    prevYear = y;
  }
  // Add final partial year
  if (prevYear && activeEquityCurve.length > 0) {
    const lastVal = activeEquityCurve[activeEquityCurve.length - 1].value;
    const ret = ((lastVal - prevYearValue) / prevYearValue) * 100;
    yearlyReturns.push({
      year: prevYear,
      return: ret,
      startValue: prevYearValue,
      endValue: lastVal,
    });
  }

  const totalReturn = ((endValue - startValue) / startValue) * 100;
  const buyCount = buyTrades.length;
  const sellCount = sellTrades.length;

  // Benchmark (Nifty 50 buy-and-hold)
  let benchmarkCurve = [];
  if (indexCandles && indexCandles.length > 0) {
    const startDateStr = activeEquityCurve[0]?.date;
    const bStartIdx = indexCandles.findIndex(c => c.date >= startDateStr);
    if (bStartIdx >= 0) {
      const bStartPrice = indexCandles[bStartIdx].close;
      benchmarkCurve = indexCandles.slice(bStartIdx).map(c => ({
        date: c.date,
        value: (c.close / bStartPrice) * initialCapital,
      }));
    }
  }

  // Enrich yearly returns with benchmark returns
  if (benchmarkCurve.length > 0) {
    let prevBenchYearValue = benchmarkCurve[0].value;
    let prevBenchYear = benchmarkCurve[0].date.slice(0, 4);
    const benchByYear = {};
    for (const b of benchmarkCurve) {
      const y = b.date.slice(0, 4);
      if (y !== prevBenchYear) {
        benchByYear[prevBenchYear] = ((b.value - prevBenchYearValue) / prevBenchYearValue) * 100;
        prevBenchYearValue = b.value;
        prevBenchYear = y;
      }
    }
    // Final year
    const lastBench = benchmarkCurve[benchmarkCurve.length - 1];
    benchByYear[prevBenchYear] = ((lastBench.value - prevBenchYearValue) / prevBenchYearValue) * 100;

    for (const yr of yearlyReturns) {
      yr.benchmarkReturn = benchByYear[yr.year] ?? null;
    }
  }

  return {
    equityCurve: activeEquityCurve,
    drawdownCurve,
    benchmarkCurve,
    monthlyReturns,
    yearlyReturns,
    trades,
    metrics: {
      totalReturn: totalReturn.toFixed(1),
      cagr: cagr.toFixed(1),
      maxDrawdown: maxDD.toFixed(1),
      sharpe: annualizedSharpe.toFixed(2),
      totalTrades: trades.length,
      buyCount,
      sellCount,
      winRate: sellTrades.length > 0 ? ((wins / sellTrades.length) * 100).toFixed(0) : "N/A",
      startValue: startValue.toFixed(0),
      endValue: endValue.toFixed(0),
      years: years.toFixed(1),
      cashCallCount: trades.filter(t => t.reason === "CASH_CALL").length / Object.keys(stockData).length,
    },
    holdings: Object.entries(holdings).map(([sym, h]) => ({ symbol: sym, shares: h.shares, entryPrice: h.entryPrice, entryDate: h.entryDate })),
  };
}

// ── Default Parameters ───────────────────────────────

export const DEFAULT_PARAMS = {
  portfolioSize: 25,
  exitRankMultiplier: 2,
  sharpeWeight: 1.0,
  proximityWeight: 0.0,
  skipMonths: 1,
  athRecencyMonths: 6,
  athProximityPct: 25,
  volumeThresholdCr: 2,
  cashCallEnabled: true,
  cashCallMA: 50,
  initialCapital: 1000000,
  txnCostPct: 0.2,
  maxNifty50Pct: 32,
};
