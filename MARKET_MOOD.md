# Market Mood Indicator (MMI)

Alpha measures broad NSE market regime health on a `0–100` scale using three orthogonal, backtest-validated pillars. Every eligible stock has one vote, so a move in a few heavyweights has limited influence. Changing the heatmap index leaves MMI unchanged.

## Calculation (`v4_ewma94_50_30_20`)

1. Read the daily broad-market health series (`market_health_history_daily`, built consistently from `ScreenerPrice` excluding BE/BZ/unwhitelisted ETFs + `IndexHistory` `NIFTY50`). Exclude future IST dates, invalid values, and days covering fewer than 500 stocks. Dedupe dates.
2. Compute three pillars:
   - **Trend breadth (`× 50%`)**: `B_t = mean(% above 20 DMA, % above 50 DMA, % above 200 DMA)` — absolute participation anchor so prolonged bear markets stay depressed and major bottoms reach Risk-Off (`≤ 20`).
   - **52W NH−NL rank (`× 30%`)**: `rank_252(% within 10% of 52W High − % within 10% of 52W Low)` — rolling 252-session midrank percentile against strictly prior sessions (excludes today).
   - **Vol calm — EWMA (`× 20%`)**: `100 − rank_252(NIFTY 50 RiskMetrics EWMA λ=0.94 annualized vol)` — eliminates the 20-day boxcar cliff jump when large moves age out of the window.
3. Blend `raw_t = 0.50 × B_t + 0.30 × nhNlRank_t + 0.20 × volCalmRank_t`.
4. Smooth causally with a **5-day EMA** (`α = 2/6`) and round to the nearest integer in `[0, 100]`.
5. Compute the **5-session slope** (`Δ5d = score_t − score_{t−5}`): `rising` (`> +3`), `falling` (`< −3`), or `stabilizing`.

This formula is parity-tested against `scripts/fixtures/mmi-parity-v4.json`. Daily A/D ratio is intentionally kept **out** of the regime score (backtests showed it increases whipsaw and lowers OOS IC) and displayed separately in the card's **Today's tape** strip alongside % advancing and Nifty 50 day change.

## Regime Zones

| Score | Zone | Empirical Meaning (`2003–2026`) |
|-------|------|---------------------------------|
| `0–20` | **Risk-Off** | Broad breakdown & elevated volatility; weakest forward momentum returns |
| `21–39` | **Cautious** | Below-trend participation; slope distinguishes falling vs stabilizing |
| `40–60` | **Neutral** | Mixed breadth and volatility |
| `61–79` | **Bullish** | Healthy broad trend and calm volatility |
| `80–100` | **Risk-On** | Broad strength across 52W highs; historically strongest forward momentum returns |

Readings are flagged stale after four calendar days. The Markets panel supports `30D`, `90D`, `6M`, and `1Y` views and drag-to-compare against Nifty 50.

## 26-Year Validation Summary (`2003–2026`, Survivorship-Bias-Free)

Validated in `backtest/backend/mmi_backtest.py` against `nse_panel.pkl.gz` (5,170 ISINs, 2,523 delisted/inactive, 6,673 trading days), split into in-sample (`2003–2016`) and frozen out-of-sample (`2017–2026`):

| Metric | Previous (`v0`, W=120) | New (`v3_simple_ema5`, W=252) | Change |
|--------|------------------------|-------------------------------|--------|
| Zone flips / year | `53.5` | **`20.1`** | **−62% whipsaw** |
| Coverage-shift jump error (`+59%` universe) | `−21.0 pts` | **`−2.0 pts`** | **−90% distortion** |
| Nifty 50 OOS 1Y Spearman IC | `+0.049` | **`+0.172`** | **3.5× stronger** |
| Hybrid 30/70 OOS 6M Spearman IC | `+0.106` | **`+0.274`** | **2.6× stronger** |
| Hybrid 30/70 OOS 1Y Spearman IC | `+0.163` | **`+0.406`** | **2.5× stronger** |
| Balanced zone occupancy (`0–20` … `80–100`) | `15 / 18 / 25 / 26 / 15%` | `12 / 21 / 28 / 27 / 11%` | Well-calibrated |

### Key Empirical Findings
- **Momentum is regime-following, not contrarian**: Across Alpha's **30/70 Hybrid Momentum** (`22.79% CAGR`, `1,525 trades`), **Raw Sharpe Top-25**, and the official **NIFTY 500 Momentum 50** index, Risk-Off (`0–20`) entries averaged **+19.4%** over 1Y vs **+43.8%** in Strong (`80–100`). Closed Hybrid trades entered in Risk-Off averaged `+5.8%` (`42.9%` win rate) vs `+20.6%` (`64.3%` win rate) in Strong.
- **Dry-powder waiting hurt returns**: Staging cash at 6%/yr waiting for `MMI ≤ 20/30/39` lagged immediate deployment by `−9.9` to `−14.5 pp` on Hybrid Momentum (`−4.7` to `−5.2 pp` on Nifty 50).
- **Slope matters in weak regimes**: Within `MMI ≤ 25`, rising readings averaged `+18.4%` (`68.0%` win, `−12.2%` avg fwd DD) vs falling `+15.8%` (`58.5%` win, `−14.2%` avg fwd DD).
- **Why no Gold / FII / A-D thrust pillar**: `GOLDBEES` has a 1,001-day gap (`2011–2014`) in local history, FII index futures lack free 26-year history, and leave-one-out ablation showed dropping the noisy 10d A/D thrust **improved** OOS IC (`+0.416 → +0.454`) and cut whipsaw (`32 → 21 flips/yr`).
- **Portfolio cash call not enabled**: A defensive `MMI ≤ 20` cash call beat Always-100% pre-tax across `2003–2026` (`25.9%` vs `22.8%`) and `2017–2026` (`29.1%` vs `25.8%`, `−36.4%` vs `−43.2%` MaxDD), but stays off pending a tax- and slippage-adjusted study.

## During an NSE session

While Markets is visible, the first breadth refresh in each clock minute uses current-session Upstox daily OHLC prices and Nifty 50 to estimate the score if the session ended now. The dial, factors, navigation icon and diamond at the chart endpoint share this reading. Comparisons ending today use the same provisional Nifty price. The rounded score can stay unchanged as factors move.

The Live badge appears only for a fresh reading. Its tooltip shows when the uncached quote request started in IST. The daily candle timestamp identifies its trading session. It does not indicate when each stock last traded. The estimate requires at least 500 valid quotes covering 90% of the previous screener's eligible universe, a current Nifty candle and a snapshot at most 90 seconds old. Last-price-only fallbacks cannot supply intraday extremes. New listings, missing quotes and changes to eligibility can cause differences from the closing score.

The daily screener prepares rolling inputs for the following session. Vercel runs it at 16:15 IST on weekdays, after the 16:00 trading-date cutoff. For a first installation with existing confirmed history, the following command prepares inputs without changing rankings or daily history.

```sh
node --env-file=.env.local --conditions=react-server --import tsx scripts/prepare-live-mood.ts
```

The shared AppConfig records hold only the latest input set, refresh lease and provisional reading. A session never reuses another date's provisional reading. At close the badge disappears and the panel retains the provisional reading until the daily history contains a valid score for that session. Check the LiveMMI logs over the first five trading days for quote coverage, calculation time, skipped updates and differences at settlement.

Run both test suites with the following commands.

```sh
node --import tsx scripts/test-market-mood.ts
node --conditions=react-server --import tsx scripts/test-live-mood-store.ts
```
