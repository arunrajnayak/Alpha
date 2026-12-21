# Momentum Strategy — Locked Rules

## Universe
- **Exchange**: NSE Equity only
- **Min Market Cap**: ₹1,000 Cr (live-only filter, not backtestable)
- **Circuit filter**: Exclude stocks with 2% or 5% circuit limits (live-only, not backtestable)
- **BE category filter**: Exclude stocks in trade-to-trade / BE segment (live-only, not backtestable)
- **Min Price**: ₹50 (exemption: GOLDBEES, SILVERBEES)
- **Volume Filter**: Median daily turnover > ₹1 Cr, measured over 6-month (126 trading days) lookback
- **200 DMA**: Stock must be trading above its 200-day moving average (entry filter)
- **History**: ≥ 252 trading days (~12 months) of price history (gate)

## Scoring
- **Method**: Composite = sharpeWeight × avgSharpe + proximityWeight × athProximity
- **Sharpe Windows**: 12-month + 6-month + 3-month, averaged equally
- **Skip**: 1-month skip applied to 3-month window only (avoids mean-reversion noise)
- **Sharpe Weight**: 0.5
- **ATH Proximity Weight**: 0.5
- **ATH Proximity**: price / all-time high (1.0 = at ATH, 0.75 = 25% below ATH)

## Entry Rules
- Stock must be above 200 DMA **AND** within 30% of all-time high (ATH)
- Both conditions must be true simultaneously
- Stock must pass volume filter (₹1 Cr median daily turnover)
- Stock must pass price filter (₹50 min, except ETF whitelist)
- Stock must pass market cap filter (₹1,000 Cr min, live only)
- Buy top-ranked stocks to fill portfolio to 25 positions
- Equal weight allocation (portfolio value / 25 per stock)

## Exit Rules
- **Rank exit**: Sell if stock rank drops below 50 (portfolioSize × exitRankMultiplier)
- **Filter exit**: Sell if stock fails BOTH conditions simultaneously:
  - Below 200 DMA **AND** outside 25% of all-time high (ATH)
  - If either condition still holds, stock is rescued (kept in portfolio)
- **Min hold**: Do not sell any stock held less than 2 weeks (avoids pullback whipsaw)
- **Cash call exit**: Sell all positions when Nifty 50 < 50-day MA (overrides other rules)

## Portfolio Construction
- **Size**: 25 stocks
- **Exit Rank Multiplier**: 2× (exit rank = 50)
- **Rebalance Frequency**: Weekly
- **Transaction Cost**: 0.2% per trade (buy and sell)

## Cash Call (Market Regime Filter)
- **Status**: DISABLED (locked off)
- Tested extensively: Nifty 50 < 50DMA sell-all, freeze-only, portfolio trailing stop, gold replacement
- Sell-all cash call has 62% false positive rate post-2008 — costs ~2-3% CAGR in missed gains
- Post-2008, every crash recovered quickly (V-shaped); the cash call misses the recovery
- Rely on stock-level filters (200DMA + ATH proximity) for natural de-risking
- Tradeoff accepted: higher MaxDD (-57%) in exchange for higher CAGR (+2.3%/yr)

## Filters Tested and Rejected
- **ATH Recency**: No impact — removed
- **Minimum 1-Year Return**: Every threshold hurts — removed
- **R2 Scoring**: Sharpe dominates R2 by 1-2% CAGR — rejected
- **Skip on all windows**: Skip-3m-only (22.0%) > skip-all (21.4%) — rejected
- **OR mode for entry**: ATH OR 200DMA neutralises the ATH filter — rejected
- **Soft ATH (score signal only)**: No impact vs disabled — rejected

## Backtest Results (Locked Config)
| Period | CAGR | MaxDD | Sharpe | Trades |
|--------|------|-------|--------|--------|
| Full (2003–2026) | 24.6% | -58.0% | 0.98 | 2807 |

## Parameters Summary (for code)
```json
{
  "portfolioSize": 25,
  "exitRankMultiplier": 2,
  "sharpeWeight": 0.5,
  "proximityWeight": 0.5,
  "skipMonths": 1,
  "athProximityPct": 30,
  "exitAthProximityPct": 25,
  "volumeThresholdCr": 1.0,
  "volumeLookbackDays": 126,
  "cashCallEnabled": false,
  "minHoldWeeks": 2,
  "mcapMinCr": 1000,
  "excludeCircuit": true,
  "excludeBECategory": true,
  "rebalanceFreq": "weekly",
  "txnCostPct": 0.2
}
```

## Key Design Decisions
1. **Entry strict, exit lenient**: Tight entry (200DMA AND ATH 30%) ensures quality; OR exit logic prevents unnecessary churn from temporary pullbacks
2. **Min hold period over wider WRH**: 2-week hold floor directly solves mean-reversion whipsaw; better than holding weaker-ranked stocks via wider exit rank
3. **Cash call on Nifty 50 MA50**: Strongest crash protection (-4.2% in 2008 vs -55.5% without); slight CAGR cost (~0.1%) but halves max drawdown
4. **Volume as market cap proxy**: 1Cr daily turnover threshold filters out most micro-caps in backtesting; explicit 1000Cr mcap filter applied only in live trading
5. **ETF whitelist**: GOLDBEES and SILVERBEES exempt from ₹50 price filter to allow gold/silver exposure
