# Alpha UI polish

Branch `codex/alpha-ui-polish` starts from `f5f7e96`. This follow-up updates the [earlier page review](ALPHA_UI_PLAN.md). MUI Core remains the control library. The MUI X pickers and React CountUp are gone. Motion is imported from `motion/react`. Node 24 matches the Android toolchain.

## Review by page

| Area | What to check |
| --- | --- |
| Live | Watch a price tick. Headline values roll with NumberFlow while the dense dynamics table flashes. Lock during a price update and confirm private amounts disappear immediately. Image capture uses final values. |
| Dashboard | Compare the summary, chart and contributor positions during loading and after refresh. Locking removes valuation, P&L and private chart panels. Try the equity curve’s custom start and end dates. |
| Markets | Switch indices during refresh. Check that the last selection wins and chart frames stay in place while data loads. |
| Screener | Switch between prefiltered stocks and the portfolio. The pending tab indicates progress. Ranking rows and placeholders follow the same column order. |
| Stock | Switch symbols and check the new quote, chart range, key statistics and profile. The symbol keys the view so the previous quote does not animate into the next one. |
| Portfolio | Compare current, historical and virtualized headers, including locked columns. Retry after a failed refresh without clearing cached rows. |
| Snapshots | Switch daily, weekly and monthly views rapidly. Check the header during navigation, then open a day’s holdings. A failed lookup has a retry action. |
| Trades | Try invalid dates, a leap day and a month boundary. Compare daily and grouped headers. A rejected write leaves the form or preview available. A confirmed write with failed recalculation offers a calculation-only retry. An interrupted response prompts a transaction review. |
| Exits | Compare loading and sorted headers in both privacy states. Check retry and stale-data messages. |
| Settings | Compare the broker, preferences, freshness and tools sections before and after loading. |
| Navigation | Check the same active destination in the header, drawer and phone tabs. On Android, Back should dismiss the calendar before its trade dialog, then navigate history. |

## Repeatable checks

Use a disposable database and local fixtures. The calendar fixture needs Chromium at `CHROME_PATH` or `/usr/bin/chromium`.

```sh
npm run lint
npm run build
node --test scripts/test-live-performance.cjs scripts/test-portfolio-quotes.cjs scripts/test-page-data.cjs scripts/test-screener-reasons.cjs
node scripts/test-ui-controls.cjs
node scripts/test-rebalance-ui.cjs
node scripts/test-market-date.cjs
node scripts/test-trade-recovery.cjs
```

The trade recovery test runs the server actions with mocked persistence and recalculation. The browser date test checks India and US Pacific time zones and directly invokes the overlay dismissal handler. Neither test places orders.

## Production entry assets

The table compares unique JS and CSS files listed in each route’s Next.js client reference manifest. Each file was gzipped independently before summing and rounding to KiB. These figures exclude lazy chunks, images, data and network overhead.

| Route | Baseline KiB | Revised KiB | Change KiB |
| --- | ---: | ---: | ---: |
| / | 272 | 266 | -6 |
| /dashboard/ | 266 | 267 | 1 |
| /market/ | 420 | 418 | -2 |
| /screener/ | 264 | 265 | 1 |
| /portfolio/ | 290 | 282 | -8 |
| /snapshots/ | 304 | 304 | 0 |
| /trades/ | 382 | 334 | -48 |
| /exits/ | 290 | 287 | -3 |
| /settings/ | 304 | 293 | -11 |
| /stock/[symbol]/ | 425 | 422 | -3 |

## Verification

- Production build and TypeScript passed. The four Node test files above passed all 15 tests. The browser control fixture covered 14 widths from 360 to 2560 CSS pixels. The rebalance fixture passed at 11 widths.
- A local production server with an empty SQLite database returned HTTP 200 for 13 routes at 412 and 1440 CSS pixels. No uncaught page exceptions or horizontal page overflow were observed. The checks exercised the corporate action type selector, current and historical holdings, and all three snapshot tabs.
- A synthetic Live session covered 384, 412, 1280, 1440, 1512, 1920 and 2560 pixels. Locking during an update removed the private metric. The calendar and nested dismissal fixture passed in Asia/Kolkata and America/Los_Angeles.
- Open checks include authenticated broker feeds and imports, a populated stock page, image downloads, hardware Back in Capacitor, and scrolling performance on physical devices.
