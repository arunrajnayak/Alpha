# Market Mood Indicator

Alpha measures how broadly NSE stocks are participating in a rally or decline. Each eligible stock has one vote, so a large move in a few heavyweights has limited influence. Changing the heatmap index leaves MMI unchanged.

## Research and choices

[Tickertape](https://www.tickertape.in/market-mood-index) equally weights FII index futures positioning, volatility and skew, momentum, breadth, price strength and demand for gold. [Stocker](https://www.stocker.co.in/market-mood-index) equally weights Nifty 50 momentum, advancing versus declining stocks, 52-week strength and inverted India VIX. Both use a 0–100 scale and show changes over time.

Alpha uses the breadth and price strength ideas with different inputs. The daily screener already stores consistent market-wide measures in the health series. Using these avoids mixing intraday index derivatives with end-of-day stock data. The high measure is proximity to all-time highs, which can stay depressed for longer than proximity to rolling 52-week highs. There is no separate volatility, volume, flow or fundamental valuation input. All components depend on price and can move together.

## Calculation

1. Use the last 250 health observations from the unfiltered screener. Exclude future IST dates, invalid percentages and days covering fewer than 500 stocks. Count a date once. The screener requires sufficient price history (at least 248 candles) and eligibility checks, so recent listings and some restricted stocks are excluded.
2. Let B be the simple mean of the percentages above the 20-, 50- and 200-day moving averages. Let H be the percentage within 10% of an all-time high.
3. For each of B and H, rank today's value against its own preceding 120 valid observations. Each smaller value contributes one vote and each tie half a vote. Multiply by 100/120. This gives a constant series a rank of 50.
4. Round 0.50 × B + 0.25 × rank(B) + 0.25 × rank(H) to the nearest integer. The absolute half prevents an ordinary improvement in a weak market from receiving the maximum score purely because it ranks highly. The relative half adapts to the recent distribution.

The five zones run from 0–20 (possible value), 21–39 (cautious), 40–60 (neutral), 61–79 (optimistic) to 80–100 (overheated). These are heuristic thresholds. The latest score is dated and marked outdated after four calendar days. The nav gauge hides its needle when outdated or missing. Refresh rechecks the daily series, which updates with the screener.

## Historical check

The deployed Markets page supplied 250 daily observations from 11 Dec 2025 through 23 Dec 2026. After 120 warm-up observations, a chronological replay produced 130 scores ranging from 8 to 78. There were 16 value, 45 cautious, 30 neutral, 39 optimistic and zero overheated readings. The final 1,986-stock observation had 29.57% breadth, breadth rank 10 and high-proximity rank 42.92, giving 28/100.

Coverage jumped from 1,262 to 2,245 stocks on 4 Sep 2026. Changes in membership and historical backfills can affect ranks. The app reports the reference window's coverage range. Using 30 and 70 as inclusive extremes would flag 34 low and 13 high readings. The narrower tails reserve alerts for more pronounced extremes. This sample cannot validate the high zone or establish predictive accuracy.

To evaluate reversal timing, collect several market cycles of point-in-time membership and adjusted prices, freeze the formula, and compare forward equal-weight returns and drawdowns after independent zone entries with all eligible dates. Keep later dates separate for out-of-sample validation. Value here means potential overselling. Assessing fair value would require separate valuation history.

Run `npx tsx --test scripts/test-market-mood.ts` for deterministic calculation checks.
