# Alpha UI rework · page review

See [Alpha UI polish](ALPHA_UI_POLISH.md) for the follow-up implementation, test commands and bundle comparison.

**Implementation review.** Branch `codex/alpha-ui-rework` starts at `main` commit `7446283`. The page IDs below are design targets. See the [verification record](#verification-record) for tested behavior and open checks.

Use an ID to change one decision, for example “T1 — keep the title hidden on phones” or “P2 — place the view switch above the actions.” Each page lists its implementation files under `src/` and a check for the finished UI.

| Review area | Proposed default |
| --- | --- |
| [Visual direction](#visual-direction) | Ink-dark canvas, luminous blue and violet details, sculpted glass controls and expressive financial charts. |
| [Shared design](#shared-design) | Two control sizes, one control radius, one title scale. Keep the current MUI and CSS stack. |
| [Motion and transitions](#motion-and-transitions) | Use Animate UI for interactive controls and Motion Primitives for content, numbers and layout changes. |
| [Implementation skills](#implementation-skills) | Use Animate UI recipes and reviews, with shadcn guidance for utilities and composition. |
| [Scroll Fade](#scroll-fade) | Reveal overflow at the edges of control strips, results and scrollable content. |
| [Navigation and Live](#navigation-and-live) | Keep the current destinations and session title. Separate data freshness from explanatory copy. |
| [Dashboard and Portfolio](#dashboard-and-portfolio) | Keep the greeting and chart order. Align controls in Portfolio before applying shared styles elsewhere. |
| [Market, Screener and Stock](#market-screener-and-stock) | Preserve market context and move repeated technical explanations into one place per view. |
| [Snapshots, Trades and Exits](#snapshots-trades-and-exits) | Match table styles across routes. Show the Trades heading on mobile. |
| [Settings, Corporate Actions and Database](#settings-corporate-actions-and-database) | Shorten routine descriptions and keep consequences beside sensitive actions. |

## Visual direction

Use full motion across Alpha regardless of the device’s motion preference. Offer no motion toggle or alternate animation mode. Dedicated accessibility work remains outside this rework.

- **R1** Build depth with three surfaces. Use a near-black navy canvas with a soft blue wash behind the top section, graphite panels with a fine inner highlight, and brighter translucent glass for floating navigation and dialogs. Use a short contact shadow beneath raised surfaces. Keep table bodies opaque so rows stay crisp while scrolling.
- **R2** Reserve the existing blue-to-violet gradient for the page heading, the primary action and selected details. Give selected segments a luminous blue inset with a fine top edge. On hover, brighten the edge and lift clickable cards 2px. Keep static cards still. Use green and red for financial movement and preserve market-specific color scales.
- **R3** Let the headline number lead each summary. Use Inter at 28–36px, weight 650 with tight spacing and tabular digits. Set supporting deltas at 13px with a small directional mark. Keep decimals on the baseline. Test long Indian currency strings before choosing the final responsive size.
- **R4** Draw the primary chart line over a matching area fill that fades from 18% opacity to transparent. Keep comparison lines distinct, grid lines faint and the selected point framed by a soft halo. Pair a hairline crosshair with one floating glass readout. Keep the underlying values, scales and zero line exact.
- **R5** Give every view a finished loading and empty state. Match skeletons to the final shapes, sweep one soft highlight across the group and dissolve into the loaded content. Use a small line illustration and one useful action for empty states. Avoid replaying the entrance on background refresh.

### Page details for visual review

| View | Proposed treatment |
| --- | --- |
| Navigation and search | Frosted dock, a gliding blue selection and a softly dimmed backdrop behind the search palette. |
| Live | Pair rolling P&L with a fine sparkline and a glowing endpoint while trading is active. Let the glow settle at close. |
| Dashboard | Treat the first row as one composition with aligned numbers and sparklines. Reveal the equity curve once from left to right as the cards settle. |
| Portfolio | Give the selected view a glass inset. Use a fine blue edge on the active holding and carry its highlight into the detail panel. |
| Market | Make the mood gauge the focal point. Blend its marker into the correct zone and use fine dark gutters between heatmap cells. |
| Screener | Use compact rank markers, a subtle highlight on the active sort column and restrained mini trend lines. Keep warning colors distinct. |
| Stock | Frame the symbol, price and delta above a wide chart. Expand the chart smoothly from its original bounds, keeping the selected range in view. |
| Snapshots, Daily and Weekly | Use aligned return chips, lightly tinted period headers and a thin accent on the selected date that carries into holdings. |
| Trades | Give the upload area a fine illuminated outline on drag-over. Transform the file icon into a progress indicator and then a check after confirmation. |
| Exits | Pair the impact summary with a quiet tinted surface. Let the selected market-cap category guide the eye to the updated totals. |
| Settings and Corporate Actions | Use matching icon tiles, understated dividers and compact status badges. Keep the main save action visually dominant. |
| Database | Use a dark solid grid, a raised sticky header and a thin blue loading line beneath the toolbar. |

## Shared design

The first review should show the Live summary and chart in motion, a polished Portfolio toolbar and a dialog opening from its source. Keep the dark palette, glass surfaces, financial colors, navigation, section order, charts and existing workflows. Preserve current access rules, calculations and API behavior. No Pulse mode or Storybook setup, dependencies, scripts or review steps.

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
- Include borders in measured height. A 1px group border on both sides adds 2px if each inner button already uses the full height. Size the group first and let segments fill its interior. Use `--radius-control` on the outer edge, square internal seams and an inset indicator radius of 7px for a 1px border. Remove the medium group's pill override. Keep the animated selection.
- On coarse pointers, preserve at least 44 × 44px per interactive target. Resolve compact overrides centrally and enlarge the entire row together. Apply sizing to visible controls, leaving hidden inputs alone. Allow long groups to scroll internally and adjacent actions to wrap.
- Keep geometry stable through hover, focus, selection, loading and disabled states. Reserve pill shapes for status badges and switch tracks. Keep chart marks and financial metrics independent of heading styles.

### Headings and copy

- Reuse `.page-title` and its existing clamp, `.panel-title` and one shared subtitle style. Keep semantic heading levels. Render subtitle markup and spacing only when there is useful text.
- Remove subtitles that paraphrase a title, hints that repeat a label and tooltips that repeat visible text. For example, a visible **Upload CSV** button needs no matching tooltip. Keep a short tooltip only where an unfamiliar icon needs explanation.
- Keep information that changes interpretation or prevents mistakes. Examples include the as-of date, units, the Screener requirement that all entry criteria pass, import validation and irreversible consequences. Put essential guidance beside the relevant field or action. Keep chart values available on touch and keyboard. Review narrow layouts where a text button becomes icon-only.

### Repeated layouts

- **G1** Place the title on the left and actions on the right. Use an 8px gap between controls. On phones, move the whole group below the title before shrinking labels. Use the same page gutters and panel padding as the surrounding grid.
- **G2** Give charts a section title and compact controls. Keep periods, benchmarks and units visible. Show point-specific values on interaction. Avoid duplicating the legend in a subtitle.
- **G3** Align numeric columns right with tabular digits. Keep dates, symbols and text left aligned. Use consistent header padding, sort icons and row actions. Confine horizontal scrolling to the table.
- **G4** Use a section title for dialogs, one close control and a consistent footer with the primary action last. Preserve unsaved values on validation errors. Return focus to the opener. Keep confirmations explicit about the affected record.

## Motion and transitions

The first motion review should follow a user from Live to Portfolio, through a view change and into a dialog. The selected tab should move immediately, the new content should settle into place and the dialog should open from the action that launched it. Keep the shell steady throughout.

- **V1** Use [Animate UI](https://animate-ui.com/) as the source for animated tabs, icon buttons, disclosures and dialog transitions. Adapt the indicator, icon and panel layers to Alpha’s existing controls. Keep one focus manager, one semantic button and one animation per property. Preserve MUI keyboard handling, portal behavior and the shared dimensions.
- **V2** Use [Motion Primitives](https://motion-primitives.com/) components selectively. Start with Animated Group for first paint of summary cards, Sliding Number for selected metrics, Text Morph for short status changes and Morphing Dialog for detail views. Pilot each with real Alpha content before reuse. Replace overlapping effects in the same change.
- **V3** Keep reusable pieces under `src/components/ui/` and share transition settings. Review source licenses and imports, preserve attribution and adapt compatible examples to the `motion/react` runtime and provider in `src/app/providers.tsx`. Verify the dependency tree resolves one runtime. Keep simple color and focus changes in CSS.
- **V4** Keep header, bottom navigation and scroll containers mounted. On route changes, reveal only the incoming content when ready. On back navigation restore scroll immediately. Cancel interrupted transitions and apply the latest selection. Never delay focus, input, navigation or data fetching for an exit animation.

### Proposed timing and behavior

| Interaction | Motion | Timing |
| --- | --- | --- |
| Press and release | Scale the inner icon to 94% and return. Keep the hit area fixed. | 90ms in, 140ms out |
| Tabs, filters and navigation | Glide a single highlight between measured positions. Update the selected label immediately. | 220ms, ease out |
| Route or panel entry | Fade in with a 6px rise. Use a single entrance per region. | 180ms, ease out |
| First group of summary cards | Reveal up to four cards at 35ms intervals. Skip the parent entrance for this group. | 180ms each |
| Dialog or sheet | Fade backdrop and grow panel from 98% or slide a phone sheet up 16px. | 220ms open, 150ms close |
| Numerals and status | Roll changed digits or blend a short status label within reserved space. | 180–240ms, no bounce |

- **V5** Choreograph the Live entrance over 450ms. Start the heading and toolbar together, reveal the metrics 35ms apart and begin the chart reveal as the last metric lands. Skip the parent fade. During downloads settle all effects before capture. On lock, remove sensitive content immediately, including outgoing layers.
- **V6** Animate transforms and opacity for frequent changes. Limit height animation to small disclosures. Avoid whole-table transitions on ticks, row-by-row entrances, repeated chart drawing and animation on every scroll.

- **V7** Remove system motion preference handling throughout Alpha. Set the shared Motion provider in `src/app/providers.tsx` to `reducedMotion="never"`. Remove preference queries and hooks, make styles behind `no-preference` unconditional and remove reduced-motion overrides. Review all 24 source files identified at baseline, including `system.css`, segmented controls, Live metrics, Market Mood, Stock and loading skeletons. Apply the same rule to imported animation components. Leave the device setting itself untouched.
- **V8** Keep the Live download safeguard independent of user preferences. In `LivePageClient.tsx`, inherit full motion during normal viewing and settle animations only for the captured frame. Restore motion after success, failure or cancellation. Verify identical entrance, selection and digit animations with either device setting.

## Implementation skills

- **V9** Add the [Animate UI skill](https://animate-ui.com/docs/skills) during implementation with `npx skills add imskyleen/animate-ui` at project scope. Check each component’s imports first. Use the custom motion recipes for MUI and Alpha controls. Start with the Portfolio indicator, trade upload feedback and the Rebalance step transitions. Keep the shared timing and sizing rules. Avoid bulk import swaps and check new dependencies against V3.
- **V10** Use the [shadcn skill guide](https://ui.shadcn.com/docs/skills) for utility discovery, theme mapping and component composition. Alpha currently lacks the `components.json` used for automatic project detection. If a configured shadcn component workflow is adopted, add the project skill with `npx skills add shadcn/ui` and verify aliases and theme settings with `npx shadcn info --json`. Skip project initialization for Scroll Fade alone.
- **V11** After each page, use the Animate UI skill to audit motion alongside the phone and desktop recordings. Check for competing effects, interrupted transitions, sluggish feedback and unnecessary replays. Record fixes under the page’s existing review IDs.

## Scroll Fade

- **SF1** Use the official [shadcn Scroll Fade utility](https://ui.shadcn.com/docs/utils/scroll-fade). During implementation install `shadcn` with npm and add `@import "shadcn/tailwind.css";` after Tailwind in `src/app/globals.css`. Check the shared utilities against Alpha’s current styles. Keep MUI, the existing theme and native scrolling.
- **SF2** Put the mask on the inner element that owns overflow. Keep panel glass, borders, fixed controls and sticky layers outside it. Start with `scroll-fade-x scroll-fade-[12px]` for horizontal controls and `scroll-fade-y scroll-fade-[20px]` for vertical lists. Use `[--scroll-fade-reveal:32px]` for short strips. Leave enough inset to show the selected option in full.
- **SF3** Fade only toward hidden content. At the start, keep the first item crisp. Show both edges mid-scroll and clear the trailing edge at the end. Show no fade when content fits. Use CSS feature queries to disable the utility’s static fallback where scroll timelines are unsupported. Keep Android WebView usable without extra scroll listeners.

| Scope | Apply to | Keep clear |
| --- | --- | --- |
| Shared controls, navigation and search | Horizontal `SegmentedControl`, `ChartControls` and overflowing navigation links. Vertical `StockQuickSearch` results. | Outer group borders, selected labels, search field and fixed mobile dock |
| Live and Dashboard | Range strips, overflowing heatmap controls, contributor lists and history dialog bodies | Plots, axes, endpoint labels and the entire Live snapshot during capture |
| Portfolio and Exits | View and market-cap strips, scrollable reconciliation details and Rebalance search results | Position totals, sticky symbols, broker warnings and step actions |
| Market, Screener and Stock | Overflowing filters, Strategy Rules body, stock ranges, fundamentals and peer comparisons | Wrapped Market links, mood gauge, pinned rank columns and chart gestures |
| Snapshots, Daily, Weekly and Trades | Period selector when it overflows, holdings lists, upload preview body and expanded trade detail | Dates, return totals, import errors and confirmation footer |
| Settings and Corporate Actions | Bounded AMFI, dividend, corporate action and symbol mapping lists | Standalone form, input fields, validation, Save and Clear |
| Wide tables and Database | Use a narrow horizontal fade on an isolated scrolling region only if pinned cells remain crisp. Skip the mask where the grid owns a combined viewport. | Sticky headers, frozen columns, totals, row actions, pagination and virtualized grid geometry |

- **SF4** Review every bounded scroller against this table, including nested dialogs. Avoid double masks and page-wide fades. Test fitting content, overflow at both ends, resizing, filtered lists becoming short, rapid tab changes and snapshot export. Confirm the first and last values remain fully legible at their respective ends.

## Navigation and Live

### Navigation, search and PIN

`components/layout/{Header,MobileBottomNav,StockQuickSearch}.tsx` · `components/ui/PinUnlockModal.tsx`

- **N1** Keep desktop links and mobile tab order. Align menu, search and privacy icons in equal square targets. Retain the animated active indicator and safe-area padding.
- **N2** Keep shortcut information in one place per action. Remove duplicate native titles when the same help already appears in a custom tooltip. In search, align the symbol and company name and reserve space for the active result.
- **N3** Keep the four-digit PIN prompt, error and retry feedback. Remove repeated unlock instructions. Preserve existing value masking and action visibility across every page.
- **N4** Use an Animate UI sliding highlight for desktop and bottom navigation. Let the selected icon lift 2px once. Open search with the dialog transition and move one highlight with keyboard selection. Mask values before animating the lock icon.

**Check** keyboard search, Escape, bottom navigation, lock and unlock, failed PIN and offline recovery.

### Live · `/` and `/live`

`app/LivePageClient.tsx` · `components/live/` · `app/live/page.tsx`

- **L1** Keep the session-dependent heading. Place the latest update time directly below as metadata. Align Refresh and Download as matching icon buttons.
- **L2** Align metric labels, values, changes and sparklines across cards. Reserve enough space for signed INR values and masked states. Retain the current loading boundaries during refresh.
- **L3** Preserve intraday P&L, heatmap, stock dynamics, movers and performance rank in their current order. Use compact chart controls and the same heading size across sections.
- **L4** Consolidate repeated volume explanations into one column definition with the 30-day baseline and thresholds. Keep each stock’s actual high, low, open and last price available on interaction.
- **L5** Keep the snapshot preview and share flow. Preserve the loading screen and history replacement when `/live` redirects to `/`.
- **L6** Use Sliding Number for headline P&L and portfolio value. Keep signs, ₹ separators and decimal places stable. Interrupt a roll on a newer tick and snap to the latest value during bursts. Use Text Morph only on session changes. Keep table prices immediate.

**Check** pre-open, live ticks, closed market, missing history, slow refresh and cancelled sharing. A change in price must leave adjacent controls stationary.

## Dashboard and Portfolio

### Dashboard · `/dashboard`

`app/dashboard/DashboardClient.tsx` · `components/portfolio/` · `components/exits/`

- **D1** Keep “Hello, {name}” as the page heading with the existing weekly direction icon. Skip a second Dashboard heading. Preserve the first row’s breathing room and sparkline height.
- **D2** Match the title, value and history-action alignment across holding period, win/loss, returns, market cap and gain/loss cards. Keep financial labels and comparison periods. Remove repeated instructions to open history.
- **D3** Apply G2 to equity, running alpha, drawdown and returns charts. Preserve evenly spaced month ticks and current chart heights. Keep sector and contributor history actions in their panel headers.
- **D4** Align heatmap legends, scatter plot, return distribution and waterfall headings. Keep date, return and trade details in interactive readouts. Apply G4 to history and contributor dialogs.
- **D5** Reveal the first summary cards with Animated Group once per visit. Open contributor and history details with a Morphing Dialog transition anchored to the selected card. Keep chart axes stationary during range changes.

**Check** short and long histories, negative returns, loading charts below the fold, locked amounts and one failing chart alongside working panels.

### Portfolio · `/portfolio`

`components/portfolio/{PortfolioClient,HoldingsTable,HistoricalHoldingsTable,DematReconciliationModal,RebalanceModal}.tsx` · `components/portfolio/rebalance/`

- **P1** Align Reconcile Demat and Rebalance with the heading. Keep their text on desktop. On phones place available actions together below the heading and remove unused space when hidden.
- **P2** Keep Current / Historical as a standard segmented group at the table header. Match its outer height and corners to the actions. Keep the current view visible while historical data loads.
- **P3** Use the same table header, symbol styling, price alignment and sort indicators in both views. Retain historical date context, active filters and stock links. Remove instructions that repeat column labels.
- **P4** In reconciliation, align account values and discrepancies by column. Keep mismatch details next to the affected holdings. Distinguish missing data from a zero difference.
- **P5** In Rebalance, keep the simplified initial search and broker warning. Align position tools, refinement inputs and preview actions. Preserve market depth, quantities and final review. Avoid repeating the broker warning on unrelated steps.
- **P6** Slide the Animate UI indicator between Current and Historical. Fade in the matching table body once ready. In Rebalance, move step content 8px in the direction of travel while the footer stays fixed. Reverse on Back.

**Check** long symbols, empty history, switching views rapidly, dialog cancellation and keyboard navigation. Rebalance remains hidden when locked.

## Market, Screener and Stock

### Market · `/market`

`app/market/MarketOverviewClient.tsx` · `components/market/`

- **M1** Align the heading, connection state and update time. Keep the six section links in their existing order. Use equal-height links in the mobile grid, allowing “Indices & sectors” to wrap.
- **M2** Preserve the mood zone and one-day delta. Keep the timestamp for stale readings and leave the removed tape strip out. Match breadth and movers headings without collapsing their independent loading states.
- **M3** Align index selection, market and sector heatmaps, ATH distance, health trends and FII / DII chart controls. Retain time ranges, scale legends and flows’ units. Remove descriptions that only restate chart titles.
- **M4** Move the section highlight on anchor selection. Transition the mood marker along its scale when a new reading arrives. Fade in each independently loaded panel once. On refresh, blend only changed heatmap colors.

**Check** section anchors, partial data, reconnect, stale close, heatmap refresh and retry without replacing usable panels.

### Momentum Screener · `/screener`

`components/screener/{ScreenerClient,StatsBar,RulesInfoModal,RankHistoryModal}.tsx`

- **S1** Remove the mobile title size override. Keep the IST update time below the heading. Align Sync, Export CSV and Strategy Rules. Wrap the actions together on narrow screens.
- **S2** Align summary figures and sortable headers. Keep warning and ordinary rows the same height on touch devices. Keep rank history reachable from the rank action.
- **S3** Explain DMA periods and ATH thresholds once per column. Preserve stock-specific readings and signal reasons. Keep “All criteria must pass” in Strategy Rules and distinguish entry rules from exit warnings.
- **S4** Rotate the active sort arrow and transition Sync from idle to busy to result. Open rank history from the selected rank cell with Morphing Dialog. Preserve the row anchor on close and replace sorted rows immediately.

**Check** sorting, sync in progress, export, rank history, empty results and access to warning details without hover.

### Stock detail · `/stock/[symbol]`

`components/stock/{StockDetailsClient,StockHeroHeader,InteractiveRangeChart}.tsx` · `components/chart/`

- **K1** Use the symbol as the heading and retain the company name where it identifies the business. Let long names wrap independently of price and change. Keep market status visible.
- **K2** Match compact ranges and chart actions between the inline chart and expanded modal. Preserve selected range, point inspection and zoom behavior when resizing.
- **K3** Give profile, key stats, momentum, rank, peers, fundamentals, news, events and position consistent section headings. Keep disclosure controls on long profiles. Remove repeated symbol prefixes where the page already identifies the stock.
- **K4** Keep unavailable sections distinct from missing symbols. Keep personal position details subject to existing privacy rules.
- **K5** Expand the chart frame into the full chart dialog using the source bounds. Render chart data at the destination size to keep labels sharp. Use an Animate UI disclosure for the profile. Cancel pending transitions on symbol change.

**Check** rapid symbol changes, missing profile, empty history, unavailable symbol and opening and closing the expanded chart on a phone.

## Snapshots, Trades and Exits

### Snapshots · `/snapshots`

`components/snapshots/{SnapshotTabs,DailySnapshotTable,WeeklySnapshotTable,MonthlySnapshotTable,HoldingsModal}.tsx`

- **A1** Keep one Snapshots title with Daily / Weekly / Monthly beside it. On phones put the standard segmented control on its own line. Preserve the selected period in the URL and browser history.
- **A2** Give all periods the same table typography, return chips and spacing. Keep the period clear in the date column. Remove a second period heading when the active tab already states it.
- **A3** In Daily, keep the holdings action beside its date. Show the selected date in the holdings dialog. In Weekly, use “Avg hold (days)” in place of a tooltip explaining the unit. Retain the breakdown order for combined market-cap percentages. In Monthly, keep month and year visible together.
- **A8** Slide the selected period highlight and fade in the matching table under the fixed toolbar. On rapid changes, skip intermediate views. Open holdings from the selected date with a short dialog transition.

**Check** direct links to all three views, back navigation, empty periods, locked columns and the selected date after closing holdings.

### Daily Snapshots · `/daily`

`app/daily/page.tsx` · `components/snapshots/DailySnapshotTable.tsx`

- **A4** Keep “Daily Snapshots” and the standalone all-days scope. Reuse the Daily table and dialog styling. Omit the tab bar and any extra “Daily” subtitle.
- **A5** Keep “No daily snapshots found” distinct from the tab’s “No trading activity found” so users can tell which data is missing.
- **A9** Use the same holdings transition from the date action on the standalone page. Restore focus to that row on close. Skip period-switch effects here.

**Check** a day without trades remains available here when an all-days snapshot exists.

### Weekly Snapshots · `/weekly`

`app/weekly/WeeklyTable.tsx`

- **A6** Keep the standalone heading. Replace inline cell padding and phone overrides with G3. Match date, NAV, weekly return and holding-period formatting to the tab.
- **A7** Keep separate market-cap columns and existing privacy exclusions. Share presentation helpers where the data matches. Preserve the standalone column set.
- **A10** Fade the weekly table in once when ready. Keep headers and data aligned during horizontal scroll and switch privacy columns immediately.

**Check** compare the same week across both routes, including a locked view with Total Equity hidden.

### Trades · `/trades`

`app/trades/ManageTradesClient.tsx` · `components/trades/`

- **T1** Make the currently hidden mobile Trades title visible. On desktop align search, view toggle and actions on one row where space allows. On phones use a full-width search field and a separate row for controls.
- **T2** Rename the “Default” view to “Trade list” wherever the view is named. Pair it with “Daily summary”. Match Add, Upload and Zerodha sync button dimensions. Keep one brief explanation for unfamiliar icons.
- **T3** Replace “Click to select CSV file” with “Choose CSV”. Keep one line identifying the Zerodha tradebook. Remove the second download instruction if it repeats that line. Keep the file name, validation counts, unknown symbols, duplicate warnings and import result.
- **T4** Align edit, delete and expand controls. Name row actions with their symbol. Apply G4 to trade editing, bulk rename, upload preview and deletion. Keep import history separate from the pending file.
- **T5** Rotate the expansion chevron and reveal the nested trade detail with an Animate UI disclosure. Morph the upload status from validation to preview readiness. Show a single checkmark only after a confirmed import.

**Check** symbol search, clearing a filter, expanding both views, rejected CSV, retry, cancelled edits and locked action visibility. Use disposable records for writes.

### Portfolio Exits · `/exits`

`components/exits/{ExitsTable,RebalanceImpact}.tsx`

- **E1** Retain “Portfolio Exits” on desktop and “Exits” on phones. Use the shared title scale in both. Keep Rebalance Impact in its current position and preserve its sticky header.
- **E2** Give the market-cap filter a single compact scrollable row. Keep the active category visible. Align filtered summary values and table columns. Avoid an extra subtitle naming the selected filter.
- **E3** Glide the market-cap selection and animate changed summary counts with Sliding Number. Keep the impact header fixed and update the filtered rows in one pass.

**Check** change category while sorted, scroll the impact table, test an empty category and compare masked totals.

## Settings, Corporate Actions and Database

### Settings · `/settings`

`app/settings/SettingsClient.tsx` · `app/settings/*Card.tsx`

- **F1** Align Upstox and Zerodha card titles, status labels and connection actions. Keep the distinction between market data and execution. Remove prose repeating the provider heading. Keep actionable expiry and connection errors.
- **F2** Group the Data Lock date, Save and Clear controls together. Keep the explanation that changes through the date are blocked. Make Clear visually distinct from Save. Preserve existing lock semantics.
- **F3** For Recompute Snapshots and Refresh Sector Data, keep the action, progress and result together. Replace implementation details about chunking with the last successful refresh when available. Keep freshness timestamps and failures visible.
- **F4** Align AMFI year and half selectors. Keep dividend transfer state and the effect of clearing the watermark visible. Align Old Symbol and New Symbol fields. Drop example tickers when the labels suffice.
- **F5** Match Corporate Actions field labels and sizing to the standalone form. Keep Upstox sync and action history in Settings. Preserve the existing set of supported actions on each surface.
- **F6** Transition connection badges on confirmed state changes. Animate the active sync icon only while work is pending. Replace it with a check or error icon and readable status without changing button width.

**Check** disconnected and connected providers, failed sync, long-running jobs, locked dates, invalid mappings and independently loading cards.

### Corporate Actions · `/actions`

`app/actions/page.tsx`

- **C1** Keep Back to Settings and the Corporate Actions heading. Remove “Record Splits, Bonuses, or Symbol Changes manually.” The Type selector already lists the choices.
- **C2** Match native date, symbol and type fields to standard controls. For splits and bonuses keep one multiplier example beside the field. For symbol changes replace that field with New Symbol. Keep the optional description.
- **C3** Keep validation beside the affected field and the result by the submit button. Preserve the retry guidance for partially completed actions.
- **C4** Crossfade between multiplier and new-symbol fields in one reserved slot. Make only the active input focusable. Reveal validation immediately and animate success once after the write completes.

**Check** switch types, reject nonpositive multipliers and unchanged symbols, and verify successful submission clears only the intended inputs.

### Database Viewer · `/db`

`app/db/DatabaseViewer.tsx`

- **B1** Align Select Table and Search table above the grid. Stack fields on phones. For snapshot models keep the disabled “Search unavailable” state without another hint.
- **B2** Retain compact grid density, CSV export and 20 / 50 / 100 page sizes. Match toolbar actions and pager icons to the compact size. Keep horizontal scrolling inside the grid.
- **B3** Distinguish loading, an empty table, no search matches and a failed request. Keep the selected table visible throughout.
- **B4** Use a slim progress bar above the grid during model changes. Fade in the new result once. Keep typing, paging and virtualized row recycling immediate. Ignore superseded requests.

**Check** a model change resets pagination and search. Grid page zero requests API page one. Check rapid searches, narrow screens and CSV scope against the baseline.

## Delivery and verification

1. Review the numbered proposals. Record corrections against their IDs before implementing the affected pages.
2. Prepare V9–V10, then pilot V1–V8 on the Live → Portfolio → dialog path. Pilot SF1–SF4 on chart ranges and stock search results. Review full-motion recordings at phone and desktop widths, including the opening sequence, chart inspection and dialog close. Check shared styles with Portfolio, a chart range and a Trades dialog. Compare an untouched screen and a portaled dialog for unintended changes.
3. Apply the approved changes in page groups following the order above. Include the V11 audit, short interaction recordings, paired screenshots and the relevant page checks with each change. Keep each group independently reversible.
4. Update the design guide and remove obsolete overrides only after confirming all consumers have moved to the shared rules.

### Verification record

- **V1–V3, SF1–SF4** — The local components adapt Animate UI and Motion Primitives patterns to MUI, Framer Motion and browser animations. The project includes the Animate UI skill and shadcn Tailwind utilities. Follow the [design guide](DESIGN_SYSTEM.md) for shared defaults.
- **V5, L2** — Synthetic Live data exercises INR formatting, rapid updates and locking. Locking removes the currency elements and gives the percentage trend the available space. Capture renders the target value directly. The fixture covers the summary cards only.
- **Shared controls** — Run `node scripts/test-ui-controls.cjs` in Chromium to check dimensions, selected-tab visibility, manual scroll retention and settled capture at 360, 390, 768 and 1440px. The test pairs the two smaller and two larger widths with different pointer types.
- **Portfolio** — Run `node scripts/test-rebalance-ui.cjs` for 320, 390, 768, 1024, 1280 and 1440px. The checks cover quote refresh, order edits, funding and removal.
- **Routes** — Local production smoke checks used an empty SQLite database at 390 and 1440px across 13 routes. No page-level overflow or uncaught browser errors appeared. Authenticated market feeds, populated broker flows, actual download files and Android WebView performance still need verification.
- **Build** — TypeScript and the server build passed. ESLint reported 65 warnings and zero errors. Static export stopped on the existing dynamic route `/api/cron/intraday-pnl`. Keep this route server-backed.

### Review before merging

- [ ] Record rapid tab changes, Back during a dialog transition, a burst of Live ticks, locking mid-animation and a snapshot download. Verify the latest state wins and no hidden values or intermediate digits appear in the capture.
- [ ] Compare a browser performance trace and Android WebView recording with the baseline. Check for new layout shifts, dropped frames during scrolling, duplicate transitions and delayed interaction. Fall back to a simple fade or immediate update where needed.

- [ ] Compare 360px, 390px, 768px and 1440px views using fine and coarse pointers. At normal text size, adjacent controls of the same size match within 1 CSS pixel. Check long amounts and labels for clipping or page-level overflow.
- [ ] Compare surface depth, gradient placement, digit alignment and selected states across pages. Verify loading placeholders match the loaded layout and omitted subtitles leave no gap.
- [ ] Check locked and unlocked screens after navigation and refresh. Confirm hidden values never appear in tooltips, outgoing panels or loading frames.
- [ ] Run `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm run build:static`. Record results, baseline issues and paired screenshots for changed routes. Verify the final diff contains only reviewed rework and supporting documentation.
