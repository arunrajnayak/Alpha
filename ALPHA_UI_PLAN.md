# Alpha UI rework · page review

**Draft for review.** Branch `codex/alpha-ui-rework` starts at `main` commit `7446283`. This change adds only the plan. All UI changes below are proposals.

Use an ID to change one decision, for example “T1 — keep the title hidden on phones” or “P2 — place the view switch above the actions.” Each page lists its implementation files under `src/` and a check for the finished UI.

| Review area | Proposed default |
| --- | --- |
| [Shared design](#shared-design) | Two control sizes, one control radius, one title scale. Keep the current MUI and CSS stack. |
| [Navigation and Live](#navigation-and-live) | Keep the current destinations and session title. Separate data freshness from explanatory copy. |
| [Dashboard and Portfolio](#dashboard-and-portfolio) | Keep the greeting and chart order. Align controls in Portfolio before applying shared styles elsewhere. |
| [Market, Screener and Stock](#market-screener-and-stock) | Preserve market context and move repeated technical explanations into one place per view. |
| [Snapshots, Trades and Exits](#snapshots-trades-and-exits) | Match table styles across routes. Show the Trades heading on mobile. |
| [Settings, Corporate Actions and Database](#settings-corporate-actions-and-database) | Shorten routine descriptions and keep consequences beside sensitive actions. |

## Shared design

The first review should show a real toolbar where actions and toggles align, a consistent heading hierarchy and fewer words above the data. Keep the dark palette, glass surfaces, financial colors, navigation, section order, charts and existing workflows. Preserve current access rules, calculations and API behavior. No Pulse mode or Storybook setup, dependencies, scripts or review steps.

- [ ] Capture Live, Portfolio, a chart toolbar, a trade dialog and a locked screen with synthetic data. Record viewport, pointer type, loaded and loading states. Use these same cases for comparison throughout the rework.
- [ ] Inventory local MUI `sx`, Tailwind and CSS overrides for heights, padding, radii and headings. Start with `src/app/system.css`, `src/app/globals.css`, `src/lib/theme.ts` and `src/components/ui/SegmentedControl.tsx`. Use the current components for the first pass. Evaluate any library migration separately after visual review.

Use the existing CSS variables as the source of truth. Apply them to MUI defaults, shared components, native actions and portaled dialogs. Update `DESIGN_SYSTEM.md` with the accepted values. Pixel equivalents below assume a 16px root.

| Role | Width ≥ 40rem | Width < 40rem | Usage |
| --- | --- | --- | --- |
| Standard control | 40px | 36px | Page actions, view toggles, form and dialog buttons |
| Compact control | 32px | 32px | Dense chart filters and table actions |
| Control radius | 8px | 8px | Buttons, icon buttons, fields and segmented groups |
| Panel radius | 16px | 12px | Cards and dialogs |
| Page title | 20–30px fluid | Same fluid rule | One visible page heading, weight 700, line height 1.25 |
| Section or dialog title | 16px | 14px | Weight 700, line height 1.5 |
| Optional subtitle | 14px | 14px | Weight 400, 20px line height, subdued color |

### Controls

- Use `--control-height` and `--compact-height` for the whole visible box. Give every action and toggle in a row the same size. Use 14px/600 labels and 12px horizontal padding for standard controls, 12px/600 and 10px for compact controls. Keep icon-only buttons square.
- Include borders in measured height. A 1px group border on both sides adds 2px if each inner button already uses the full height. Size the group first and let segments fill its interior. Use `--radius-control` on the outer edge, square internal seams and an inset indicator radius of 7px for a 1px border. Remove the medium group's pill override. Keep the animated selection and reduced-motion behavior.
- On coarse pointers, preserve at least 44 × 44px per interactive target. Resolve compact overrides centrally and enlarge the entire row together. Apply sizing to visible controls, leaving hidden inputs alone. Allow long groups to scroll internally and adjacent actions to wrap.
- Keep geometry stable through hover, focus, selection, loading and disabled states. Reserve pill shapes for status badges and switch tracks. Keep chart marks and financial metrics independent of heading styles.

### Headings and copy

- Reuse `.page-title` and its existing clamp, `.panel-title` and one shared subtitle style. Keep semantic heading levels. Render subtitle markup and spacing only when there is useful text.
- Remove subtitles that paraphrase a title, hints that repeat a label and tooltips that repeat visible text. For example, a visible **Upload CSV** button needs no matching tooltip. An icon-only action needs an accessible name and may need a short focusable tooltip.
- Keep information that changes interpretation or prevents mistakes. Examples include the as-of date, units, the Screener requirement that all entry criteria pass, import validation and irreversible consequences. Put essential guidance beside the relevant field or action. Keep chart values available on touch and keyboard. Review narrow layouts where a text button becomes icon-only.

### Repeated layouts

- **G1** Place the title on the left and actions on the right. Use an 8px gap between controls. On phones, move the whole group below the title before shrinking labels. Use the same page gutters and panel padding as the surrounding grid.
- **G2** Give charts a section title and compact controls. Keep periods, benchmarks and units visible. Show point-specific values on interaction. Avoid duplicating the legend in a subtitle.
- **G3** Align numeric columns right with tabular digits. Keep dates, symbols and text left aligned. Use consistent header padding, sort icons and row actions. Confine horizontal scrolling to the table.
- **G4** Use a section title for dialogs, one close control and a consistent footer with the primary action last. Preserve unsaved values on validation errors. Return focus to the opener. Keep confirmations explicit about the affected record.

## Navigation and Live

### Navigation, search and PIN

`components/layout/{Header,MobileBottomNav,StockQuickSearch}.tsx` · `components/ui/PinUnlockModal.tsx`

- **N1** Keep desktop links and mobile tab order. Align menu, search and privacy icons in equal square targets. Retain the animated active indicator and safe-area padding.
- **N2** Keep shortcut information in one place per action. Remove duplicate native titles when the same help already appears in a custom tooltip. In search, align the symbol and company name and reserve space for the active result.
- **N3** Keep the four-digit PIN prompt, error and retry feedback. Remove repeated unlock instructions. Preserve existing value masking and action visibility across every page.

**Check** keyboard search, Escape, bottom navigation, lock and unlock, failed PIN and offline recovery.

### Live · `/` and `/live`

`app/LivePageClient.tsx` · `components/live/` · `app/live/page.tsx`

- **L1** Keep the session-dependent heading. Place the latest update time directly below as metadata. Align Refresh and Download as matching icon buttons. Keep an accessible action name on each.
- **L2** Align metric labels, values, changes and sparklines across cards. Reserve enough space for signed INR values and masked states. Retain the current loading boundaries during refresh.
- **L3** Preserve intraday P&L, heatmap, stock dynamics, movers and performance rank in their current order. Use compact chart controls and the same heading size across sections.
- **L4** Consolidate repeated volume explanations into one accessible column definition with the 30-day baseline and thresholds. Keep each stock’s actual high, low, open and last price available on interaction.
- **L5** Keep the snapshot preview and share flow. Preserve the loading screen and history replacement when `/live` redirects to `/`.

**Check** pre-open, live ticks, closed market, missing history, slow refresh and cancelled sharing. A change in price must leave adjacent controls stationary.

## Dashboard and Portfolio

### Dashboard · `/dashboard`

`app/dashboard/DashboardClient.tsx` · `components/portfolio/` · `components/exits/`

- **D1** Keep “Hello, {name}” as the page heading with the existing weekly direction icon. Skip a second Dashboard heading. Preserve the first row’s breathing room and sparkline height.
- **D2** Match the title, value and history-action alignment across holding period, win/loss, returns, market cap and gain/loss cards. Keep financial labels and comparison periods. Remove repeated instructions to open history.
- **D3** Apply G2 to equity, running alpha, drawdown and returns charts. Preserve evenly spaced month ticks and current chart heights. Keep sector and contributor history actions in their panel headers.
- **D4** Align heatmap legends, scatter plot, return distribution and waterfall headings. Keep date, return and trade details in interactive readouts. Apply G4 to history and contributor dialogs.

**Check** short and long histories, negative returns, loading charts below the fold, locked amounts and one failing chart alongside working panels.

### Portfolio · `/portfolio`

`components/portfolio/{PortfolioClient,HoldingsTable,HistoricalHoldingsTable,DematReconciliationModal,RebalanceModal}.tsx` · `components/portfolio/rebalance/`

- **P1** Align Reconcile Demat and Rebalance with the heading. Keep their text on desktop. On phones place available actions together below the heading and remove unused space when hidden.
- **P2** Keep Current / Historical as a standard segmented group at the table header. Match its outer height and corners to the actions. Keep the current view visible while historical data loads.
- **P3** Use the same table header, symbol styling, price alignment and sort indicators in both views. Retain historical date context, active filters and stock links. Remove instructions that repeat column labels.
- **P4** In reconciliation, align account values and discrepancies by column. Keep mismatch details next to the affected holdings. Distinguish missing data from a zero difference.
- **P5** In Rebalance, keep the simplified initial search and broker warning. Align position tools, refinement inputs and preview actions. Preserve market depth, quantities and final review. Avoid repeating the broker warning on unrelated steps.

**Check** long symbols, empty history, switching views rapidly, dialog cancellation and keyboard navigation. Rebalance remains hidden when locked.

## Market, Screener and Stock

### Market · `/market`

`app/market/MarketOverviewClient.tsx` · `components/market/`

- **M1** Align the heading, connection state and update time. Keep the six section links in their existing order. Use equal-height links in the mobile grid, allowing “Indices & sectors” to wrap.
- **M2** Preserve the mood zone and one-day delta. Keep the timestamp for stale readings and leave the removed tape strip out. Match breadth and movers headings without collapsing their independent loading states.
- **M3** Align index selection, market and sector heatmaps, ATH distance, health trends and FII / DII chart controls. Retain time ranges, scale legends and flows’ units. Remove descriptions that only restate chart titles.

**Check** section anchors, partial data, reconnect, stale close, heatmap refresh and retry without replacing usable panels.

### Momentum Screener · `/screener`

`components/screener/{ScreenerClient,StatsBar,RulesInfoModal,RankHistoryModal}.tsx`

- **S1** Remove the mobile title size override. Keep the IST update time below the heading. Align Sync, Export CSV and Strategy Rules. Wrap the actions together on narrow screens.
- **S2** Align summary figures and sortable headers. Keep warning and ordinary rows the same height on touch devices. Keep rank history reachable from the rank action.
- **S3** Explain DMA periods and ATH thresholds once per column. Preserve stock-specific readings and signal reasons. Keep “All criteria must pass” in Strategy Rules and distinguish entry rules from exit warnings.

**Check** sorting, sync in progress, export, rank history, empty results and access to warning details without hover.

### Stock detail · `/stock/[symbol]`

`components/stock/{StockDetailsClient,StockHeroHeader,InteractiveRangeChart}.tsx` · `components/chart/`

- **K1** Use the symbol as the heading and retain the company name where it identifies the business. Let long names wrap independently of price and change. Keep market status visible.
- **K2** Match compact ranges and chart actions between the inline chart and expanded modal. Preserve selected range, point inspection and zoom behavior when resizing.
- **K3** Give profile, key stats, momentum, rank, peers, fundamentals, news, events and position consistent section headings. Keep disclosure controls on long profiles. Remove repeated symbol prefixes where the page already identifies the stock.
- **K4** Keep unavailable sections distinct from missing symbols. Keep personal position details subject to existing privacy rules.

**Check** rapid symbol changes, missing profile, empty history, unavailable symbol and opening and closing the expanded chart on a phone.

## Snapshots, Trades and Exits

### Snapshots · `/snapshots`

`components/snapshots/{SnapshotTabs,DailySnapshotTable,WeeklySnapshotTable,MonthlySnapshotTable,HoldingsModal}.tsx`

- **A1** Keep one Snapshots title with Daily / Weekly / Monthly beside it. On phones put the standard segmented control on its own line. Preserve the selected period in the URL and browser history.
- **A2** Give all periods the same table typography, return chips and spacing. Keep the period clear in the date column. Remove a second period heading when the active tab already states it.
- **A3** In Daily, keep the holdings action accessible by name. Show the selected date in the holdings dialog. In Weekly, use “Avg hold (days)” in place of a tooltip explaining the unit. Retain the breakdown order for combined market-cap percentages. In Monthly, keep month and year visible together.

**Check** direct links to all three views, back navigation, empty periods, locked columns and the selected date after closing holdings.

### Daily Snapshots · `/daily`

`app/daily/page.tsx` · `components/snapshots/DailySnapshotTable.tsx`

- **A4** Keep “Daily Snapshots” and the standalone all-days scope. Reuse the Daily table and dialog styling. Omit the tab bar and any extra “Daily” subtitle.
- **A5** Keep “No daily snapshots found” distinct from the tab’s “No trading activity found” so users can tell which data is missing.

**Check** a day without trades remains available here when an all-days snapshot exists.

### Weekly Snapshots · `/weekly`

`app/weekly/WeeklyTable.tsx`

- **A6** Keep the standalone heading. Replace inline cell padding and phone overrides with G3. Match date, NAV, weekly return and holding-period formatting to the tab.
- **A7** Keep separate market-cap columns and existing privacy exclusions. Share presentation helpers where the data matches. Preserve the standalone column set.

**Check** compare the same week across both routes, including a locked view with Total Equity hidden.

### Trades · `/trades`

`app/trades/ManageTradesClient.tsx` · `components/trades/`

- **T1** Make the currently hidden mobile Trades title visible. On desktop align search, view toggle and actions on one row where space allows. On phones use a full-width search field and a separate row for controls.
- **T2** Rename the “Default” view to “Trade list” in accessible labels and any visible help. Pair it with “Daily summary”. Match Add, Upload and Zerodha sync button dimensions. Keep a single accessible explanation for unfamiliar icons.
- **T3** Replace “Click to select CSV file” with “Choose CSV”. Keep one line identifying the Zerodha tradebook. Remove the second download instruction if it repeats that line. Keep the file name, validation counts, unknown symbols, duplicate warnings and import result.
- **T4** Align edit, delete and expand controls. Name row actions with their symbol. Apply G4 to trade editing, bulk rename, upload preview and deletion. Keep import history separate from the pending file.

**Check** symbol search, clearing a filter, expanding both views, rejected CSV, retry, cancelled edits and locked action visibility. Use disposable records for writes.

### Portfolio Exits · `/exits`

`components/exits/{ExitsTable,RebalanceImpact}.tsx`

- **E1** Retain “Portfolio Exits” on desktop and “Exits” on phones. Use the shared title scale in both. Keep Rebalance Impact in its current position and preserve its sticky header.
- **E2** Give the market-cap filter a single compact scrollable row. Keep the active category visible. Align filtered summary values and table columns. Avoid an extra subtitle naming the selected filter.

**Check** change category while sorted, scroll the impact table, test an empty category and compare masked totals.

## Settings, Corporate Actions and Database

### Settings · `/settings`

`app/settings/SettingsClient.tsx` · `app/settings/*Card.tsx`

- **F1** Align Upstox and Zerodha card titles, status labels and connection actions. Keep the distinction between market data and execution. Remove prose repeating the provider heading. Keep actionable expiry and connection errors.
- **F2** Group the Data Lock date, Save and Clear controls together. Keep the explanation that changes through the date are blocked. Make Clear visually distinct from Save. Preserve existing lock semantics.
- **F3** For Recompute Snapshots and Refresh Sector Data, keep the action, progress and result together. Replace implementation details about chunking with the last successful refresh when available. Keep freshness timestamps and failures visible.
- **F4** Align AMFI year and half selectors. Keep dividend transfer state and the meaning of clearing the watermark accessible. Align Old Symbol and New Symbol fields. Drop example tickers when the labels suffice.
- **F5** Match Corporate Actions field labels and sizing to the standalone form. Keep Upstox sync and action history in Settings. Preserve the existing set of supported actions on each surface.

**Check** disconnected and connected providers, failed sync, long-running jobs, locked dates, invalid mappings and independently loading cards.

### Corporate Actions · `/actions`

`app/actions/page.tsx`

- **C1** Keep Back to Settings and the Corporate Actions heading. Remove “Record Splits, Bonuses, or Symbol Changes manually.” The Type selector already lists the choices.
- **C2** Match native date, symbol and type fields to standard controls. For splits and bonuses keep one multiplier example beside the field. For symbol changes replace that field with New Symbol. Keep the optional description.
- **C3** Keep validation beside the affected field and the result by the submit button. Preserve the retry guidance for partially completed actions.

**Check** switch types, reject nonpositive multipliers and unchanged symbols, and verify successful submission clears only the intended inputs.

### Database Viewer · `/db`

`app/db/DatabaseViewer.tsx`

- **B1** Align Select Table and Search table above the grid. Stack fields on phones. For snapshot models keep the disabled “Search unavailable” state without another hint.
- **B2** Retain compact grid density, CSV export and 20 / 50 / 100 page sizes. Match toolbar actions and pager icons to the compact size. Keep horizontal scrolling inside the grid.
- **B3** Distinguish loading, an empty table, no search matches and a failed request. Keep the selected table visible throughout.

**Check** a model change resets pagination and search. Grid page zero requests API page one. Check rapid searches, narrow screens and CSV scope against the baseline.

## Delivery and verification

1. Review the numbered proposals. Record corrections against their IDs before implementing the affected pages.
2. Pilot shared styles with Portfolio, a chart range and a Trades dialog. Compare an untouched screen and a portaled dialog for unintended changes.
3. Apply the approved changes in page groups following the order above. Include paired screenshots and the relevant page checks with each change. Keep each group independently reversible.
4. Update the design guide and remove obsolete overrides only after confirming all consumers have moved to the shared rules.

### Review before merging

- [ ] Compare 360px, 390px, 768px and 1440px views using fine and coarse pointers. At normal text size, adjacent controls of the same size match within 1 CSS pixel. Confirm all targets remain usable at 200% zoom without clipping or page-level horizontal overflow.
- [ ] Check keyboard order, visible focus, accessible names, selected states, reduced motion and touch access to essential information. Verify loading placeholders match the loaded layout and omitted subtitles leave no gap.
- [ ] Check locked and unlocked screens after navigation and refresh. Confirm hidden values never appear in tooltips, accessible names or loading frames.
- [ ] Run `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm run build:static`. Record results, baseline issues and paired screenshots for changed routes. Verify the final diff contains only reviewed rework and supporting documentation.
