---
name: screener-scoring
description: Guide to understanding and modifying the momentum screener scoring formula in Alpha Portfolio Tracker. Use when changing scoring weights, filters, lookback windows, or exit signal logic. IMPORTANT — the formula must stay in sync with the Python backtest engine.
---

# Momentum Screener Scoring

> [!CAUTION]
> The screener formula in `src/lib/screener/scoring.ts` MUST stay numerically identical to the Python backtest engine. Any change here must be replicated in the backtest engine and vice versa.

## Formula

Compute daily residuals as stock return minus one-year beta times NIFTY 50 return, aligned by date. For each of the three horizons, standardize raw and residual Sharpes separately over eligible stocks using sample standard deviations. Clip each Z-score to ±3 before averaging. The daily screener ranks stocks for biweekly review. The raw average Sharpe remains a diagnostic.

New stock entries allow at most 25 single-price days (O=H=L=C) in 252 sessions with no 60-session C2C limit. Exclude suspected ±5% bands (at least three absolute moves of 4.7–5.25% and none larger in 63 sessions). BE/BZ stocks become eligible immediately on returning to EQ if other filters pass. These restrictions exempt existing holdings and whitelisted ETFs.

File: `src/lib/screener/scoring.ts`

```
Composite Score = mean(Sharpe_12m, Sharpe_6m, Sharpe_3m)

For each window:
  Sharpe = (mean_daily_return × 252) / (sample_std × √252)
  Risk-free rate = 0
  ddof = 1 (sample standard deviation)
```

### Lookback windows
| Period | Trading days | End date |
|--------|-------------|----------|
| 12m | 252 | Today |
| 6m | 126 | Today |
| 3m | 63 closes | 21 days ago |

The 3m window skips the last 21 days to reduce mean reversion noise.

## Pipeline orchestration

File: `src/lib/screener/pipeline.ts`

```
daily cron (4:30 PM IST weekdays)
   ↓
ingestPrices()      ← fetch yesterday's OHLCV from Upstox → ScreenerPrice table
   ↓
updateATH()         ← update StockATH from new candles
   ↓
updateBhavcopy()    ← fetch NSE market caps → StockMarketCap
   ↓
scoreAndRank()      ← compute Sharpe, apply filters, rank all stocks
   ↓
saveScores()        ← upsert MomentumScore (today's computedDate)
   ↓
saveRankingHistory()← append to RankingHistory (50-day rolling window)
```

## Entry filters (ALL must pass to be ranked)

| Filter | Value | Source |
|--------|-------|--------|
| Market cap | ≥ ₹1,500 Cr | `StockMarketCap` (bhavcopy) |
| Price | ≥ ₹50 | Latest close |
| Price exemption | GOLDBEES, SILVERBEES | Hardcoded |
| Above 200 DMA | close ≥ SMA(200) | `ScreenerPrice` |
| ATH proximity | close ≥ 70% × ATH | `StockATH` |
| Turnover | median(close × volume, 126d) ≥ ₹1 Cr | `ScreenerPrice` |
| Circuit band | ≥ 15% (excludes 2% and 5% circuits unless held in portfolio) | NSE instrument data |
| Series | EQ series only (BE excluded unless held in portfolio; GOLDBEES/SILVERBEES permitted) | Instrument master |
| Data history | ≥ 248 trading days (~12m) | `ScreenerPrice` row count |

## Exit & Warning Signal Logic (src/app/actions/screener.ts)

A portfolio holding is evaluated daily against signal conditions:

Ranked holdings trigger an exit above rank 50. Unranked holdings trigger an exit only when below the 200 DMA and more than 25% below the all-time high. Drawdown over 20%, a 50 DMA breach, trade-to-trade status or narrow circuits are warnings. There is no trailing stop.

### 🔒 Min Hold Protection (Lock)
```typescript
const ageDays     = holdingAgeDays.get(row.symbol) ?? 9999;
const isProtected = ageDays < 14;
```
If a stock is held for **$< 14$ days**, its exit/warning signal is ignored and displays as locked (yellow lock icon in UI) to prevent premature exits.

## Modifying filters

1. Change the filter value in `src/lib/screener/scoring.ts` → `applyFilters()`
2. Update the filter table in `README.md` → Momentum Screener section
3. Re-run the pipeline to apply: `npx tsx scripts/run-pipeline.ts`
4. If the change is significant, backfill history: `npx tsx src/scripts/backfill-rank-history.ts`
