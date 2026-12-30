# Alpha design system

Keep the dark canvas, translucent panels, blue-to-violet headings and colored market data. Give controls a consistent blue selected state so that green and red can communicate performance. Pair color with a sign, label or icon.

## Where to make changes

| Concern | Source | Use |
| --- | --- | --- |
| Color | [designTokens.ts](src/lib/designTokens.ts) | Literal colors feed the MUI palette and the root CSS variables. Tailwind exposes `bg-canvas`, `bg-panel`, `text-content`, `text-subdued`, `text-gain` and `text-loss`. |
| Layout and type | [system.css](src/app/system.css) | Inter, page gutters, section gaps, panel padding, control heights, radii, focus and motion preferences |
| Surfaces and effects | [globals.css](src/app/globals.css) | `glass-card`, `gradient-text`, `btn-gradient`, badges and heatmaps |
| Legacy Material UI | [theme.ts](src/lib/theme.ts) | Keep the providers for existing privacy, sharing and biometric controls. New features use the Alpha adapters. |
| Shared controls | [ui](src/components/ui) | SegmentedControl, EmptyState, skeletons, animated values and chart helpers |

## Theme colors

Define shared palette values in `designTokens.ts`. The root layout exposes them on the HTML element so dialogs and other portals inherit them. Map them to semantic roles in `system.css` and expose each role through Tailwind v4's `@theme inline`. Alpha currently ships one dark theme.

- Pair `bg-background` with `text-foreground`, `bg-card` with `text-card-foreground`, and `bg-primary` with `text-primary-foreground`. Use `text-muted-foreground` for supporting text.
- Use `border-border` for outlines, `border-border-subtle` for table separators, `border-input` for fields and `ring-ring` for focus. Glass controls use `bg-glass-fill hover:bg-glass-hover`.
- Keep `text-gain` and `text-loss` for returns. Use `destructive` for destructive actions. Preserve the dedicated market scales and series colors.
- Use `var(--card)` and other roles in MUI sx and SVG styles. Pass literal palette values to chart libraries that parse colors in JavaScript or draw on canvas.

## Compose a page

The app layout owns the main landmark, width, scrolling, safe areas and space below the last item. Start inside that frame. Use the same grid for loading and loaded content.

```tsx
<div className="page-stack">
  <header className="page-toolbar">
    <h1 className="page-title"><span className="gradient-text">Portfolio</span></h1>
    <SegmentedControl value={view} onValueChange={handleViewChange} aria-label="Portfolio view">
      <ToggleButton value="current">Current</ToggleButton>
      <ToggleButton value="historical">Historical</ToggleButton>
    </SegmentedControl>
  </header>
  <div className="panel-grid grid-cols-1 lg:grid-cols-2">
    <section className="glass-card panel-body @container">
      <h2 className="panel-title">Current value</h2>
      <p className="metric-value">{formattedValue}</p>
    </section>
    <EmptyState title="No holdings found" />
  </div>
</div>
```

Import both `SegmentedControl` and `ToggleButton` from `@/components/ui/SegmentedControl`. The callback receives the new string value and reselecting the active option does nothing. Import EmptyState as the default from `@/components/ui/EmptyState`. Keep selection state with the feature. Use `size="small"` for chart ranges. Give every group a descriptive accessible name.

## Phase 1 components

- Keep HeroUI and NumberFlow imports inside `src/components/ui`. ESLint enforces this boundary. Style the adapters using Alpha roles in `controls.css` so global vendor resets cannot change legacy pages. Keep dark mode, glass, gradients, subtle borders and rounded controls.
- Import animation primitives through `motion/react` and use `timings` from `@/lib/ui-motion`. Motion supplies the only Framer Motion runtime.
- Use `AnimatedNumber` for changing values and `LiveValue` for signed INR, counts, percentage points and directional changes. Format percentages as points, so 1.25 displays as +1.25%. Preserve visibility checks before rendering. Pass snapshot state for static exports.
- Render the Live route through `LiveLayout`. Omitting sections renders its loading state. Pass null for unavailable charts when loaded. Register each metric frame in the frame map and supply its corresponding card. Keep static labels and layout in the frame. Pass rendered values from the controller so the loading state only needs placeholders for missing leaves. Keep deferred chart dimensions in the parent and shared ranking geometry in `RankingFrame`.
- Review new copy with the local Unslop skill. Remove duplicate hints and titles while preserving useful units, exceptions and action names.
- Define Dynamics columns in `DynamicsFrame`. Render data through the keyed `DynamicsCells` map. Pass the same visible column definitions to the header, `TableCells` and `PendingRows`. Every key requires a corresponding data cell. Use `--row-height` for loading density. Keep the sparkline and range columns static, and preserve symbol keys across sorts and price ticks.
- Use `SeriesToggle` for independently selectable chart series. Reserve `SegmentedControl` for mutually exclusive options.

## Analytics and portfolio screens

- Keep the route fallbacks thin. DashboardLayout, PortfolioLayout, MarketLayout, ScreenerLayout and StockLayout own section order for loading and populated screens. Keep data fetches in their existing controllers. Pass the loaded sections together and keep independently streamed market sections inside their own Suspense boundaries.
- Use the Dashboard chartHeights values for both dynamic imports and InViewChart. MarketChartFrame handles the pending chart body. StockMetrics derives its labels and placeholders from one list. A field addition should require a value in the ready view.
- Define holding columns in HoldingsGrid and ranking columns in RankingsTable. Render records with TableCells and use PendingRows with the same column list. Keep the chart column hidden on phones in both states. Keep one holding row implementation above and below the virtualization threshold. Key virtual rows by symbol.
- Use FullScreenDialog for the rebalance and reconciliation workspaces. Keep confirmations inside the open workspace. Use SearchSelect for controlled asynchronous symbol selection. Keep the request key tied to the query and the excluded symbols.
- SegmentedControl requires a selection by default. Supply onClear only when the group supports deselection, such as the advanced chart period. Keep hover values immediate and use AnimatedNumber for changing headline values.

## Reports and forms

- Keep each report header in its local `renderHeader` function. Pass that row to both Virtuoso and `PendingTable`. Conditional columns and grouped fragments determine the placeholder count. Use `SnapshotTabs`, `TradesToolbar`, the Settings grids and `DatabaseLayout` for both states.
- Use `Field`, `Choice`, `MarketDatePicker`, `Dialog`, `Notice` and `Toast` for forms and feedback. Show actionable errors inside a modal when retrying requires the original selection. Keep destructive actions disabled during a request.
- Use `formatMarketDate` for market days. Keep the picker value as YYYY-MM-DD, display dd/MM/yyyy, and retain the original timestamp on an unchanged edit. Keep operational timestamps separate.
- Database rows are transient. Each query key includes the model, zero-based page, size and search term. Only the action takes a one-based page. Sorting and CSV export apply to the loaded page.

## Shared navigation and motion

- Keep destinations in `layout/navigation.ts`. Desktop, drawer and bottom links share the same matching rules. The root path matches only Live.
- Use the HeroUI adapters `ActionButton`, `TextInput` and `IconButton`. Keep action state with the owning screen. Use `Selection` for controlled sliding backgrounds and give each independent group its own layout ID or Motion LayoutGroup.
- The motion components are local implementations inspired by [Motion Primitives animated backgrounds](https://github.com/ibelick/motion-primitives/blob/main/components/core/animated-background.tsx) and [Animate UI icon interactions](https://github.com/animate-ui/animate-ui/tree/main/apps/v1/apps/www/registry/icons). They reuse Motion and Lucide. No registry installer or extra runtime is required.
- The shell handles the cancelable `alpha:back` event for quick search and the drawer. Leave unhandled events to native history or exit. Browser tests simulate the event. Validate native dispatch, haptics, resume and sharing on Android before release.
- The snapshot preview, sharing feedback and privacy controls retain their existing dependencies for the separate privacy release.

## Responsive behavior

- The header and content share a 1400px maximum width at the default font size. Gutters grow from 12 to 24px. Use the Tailwind 4px spacing scale inside panels.
- The page toolbar wraps based on available room. Long filter lists scroll inside their own control. Use `min-w-0` for flexible children and let search fields shrink.
- Use `live-metrics` for the four Live cards. It moves from one column to two at 320px and four at 1024px. Use `@container` on the card so `metric-value` responds to its actual width.
- Below 768px the bottom tabs supplement the drawer. At 1280px the full navigation replaces the drawer. Use Tailwind breakpoints for page layout, since MUI has different defaults.
- Keep wide financial tables in a local scroll container. Use `var(--table-height)` for virtualized tables and max-height for shorter ones. Render EmptyState outside the table.

## Review a change

Check 320, 390, 768, 1024, 1280 and 1440px widths. Resize across navigation breakpoints, tab through controls, and switch views. Verify the page itself never scrolls horizontally, final content clears the mobile tabs, and data remains readable with privacy mode on and off. Include empty data, large Indian currency values, long symbols, touch targets and reduced motion. Run `npm run lint` and `npm run build`.

For an automated check, start the app with test data and run `python scripts/check-layout.py --port 3000`. The optional script uses Python Playwright with system Chromium or the Playwright Chromium installation. It checks the nine navigation destinations for page overflow, a single main landmark and the expected navigation controls at all six widths. Routes must be able to load their data, including the Screener instrument cache.


## Pilot checks

Use Node 24, run `npm ci` and generate Prisma with `npx prisma generate`. Use `npm run lint` locally and `npm run lint:full` for uncached validation. Run `npm run typecheck` before building.

Run `npm run storybook` for local examples. For automated checks, install Python Playwright and Chromium, then run `npm run build-storybook` and `npm run test:ui`. The test serves only the built stories on loopback. It uses synthetic data and needs no credentials. Use `npm run test:layout -- --port 3000` separately against a locally running app with disposable data.

The **Market session** stories mount the actual Live client. Storybook substitutes the live context, market breadth and sparkline requests at build time. Keep these fixtures outside `src` and keep the browser check for unexpected API calls. The locked example only exercises the existing masked presentation.

The **Positions** story is a component pilot. It pairs a rolling cost total with stable, symbol-keyed Virtuoso rows. Keep recycled cell amounts static. The controlled `Dialog` owns presentation while its caller owns draft state and cancellation. `MarketDatePicker` accepts a valid calendar date as `YYYY-MM-DD` or null and displays `dd/MM/yyyy`. Preserve calendar dates without passing them through a device-local timestamp. Use IST for Live session dates, update times and intraday ticks.

The **Analytics** stories cover loading layouts, current and historical holdings, masking, virtual scrolling, reconciliation, screener requests, stock ranges and missing chart history. The ranking fixture delays the All Ranked response so the browser suite can switch back to Portfolio before it resolves. These checks use synthetic records and never submit a broker order.
