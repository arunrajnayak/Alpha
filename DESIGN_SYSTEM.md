# Alpha design system

Keep the dark canvas, translucent panels, blue-to-violet headings and colored market data. Give controls a consistent blue selected state so that green and red can communicate performance. Pair color with a sign, label or icon.

## Where to make changes

| Concern | Source | Use |
| --- | --- | --- |
| Color | [designTokens.ts](src/lib/designTokens.ts) | Literal colors feed the root CSS variables and HeroUI dark theme bridge. Tailwind exposes `bg-canvas`, `bg-panel`, `text-content`, `text-subdued`, `text-gain` and `text-loss`. |
| Layout and type | [system.css](src/app/system.css) | Inter, page gutters, section gaps, panel padding, control heights, radii, HeroUI v3 theme bridge, focus rings and responsive sizing |
| Surfaces and effects | [globals.css](src/app/globals.css) | `@heroui/styles`, `glass-card`, `gradient-text`, `btn-gradient`, badges and heatmaps |
| Shared controls | [ui](src/components/ui) | `SegmentedControl` / `SegmentedOption`, `AlphaModal` / `AlphaAlertDialog`, unified `notify` toast helper, `MotionPrimitives`, `EmptyState`, skeletons, animated values and chart helpers |
| Icons | `lucide-react` | Single uniform icon library across the entire app (replacing MUI icons and FontAwesome) |

## Theme colors

Define shared palette values in `designTokens.ts`. The root layout exposes them on the HTML element so dialogs and other portals inherit them. Map them to shadcn roles in `system.css` and expose each role through Tailwind v4's `@theme inline`. Alpha currently ships one dark theme.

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
    <SegmentedControl exclusive value={view} onChange={handleViewChange} aria-label="Portfolio view">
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

Import `SegmentedControl` and `SegmentedOption` by name from `@/components/ui/SegmentedControl`, `EmptyState` as the default from `@/components/ui/EmptyState`, `AlphaModal` / `AlphaAlertDialog` from `@/components/ui/AlphaModal`, and `notify` from `@/components/ui/toast`. Keep selection state with the feature. Use `size="small"` for chart ranges. Give every group a descriptive accessible name.

## Shared geometry and motion

Use [polish.css](src/app/polish.css) for shared visual states. Standard and compact controls measure 40px and 32px on desktop. Below 768px standard controls measure 36px. Both sizes measure 44px on coarse pointers. The segmented group owns the 1px border on each edge. Curve scale: `10px` controls (`--radius-control` / `rounded-lg`), `9px` nested segmented pills, `8px` inner nested controls (`rounded-md`), `6px` badges (`rounded-sm`), `4px` micro chips (`rounded-xs`), and `16px` panels (`--radius-panel` / `rounded-xl` / `rounded-2xl`) that reduce to `12px` below 768px.

Use `page-title` (fluid 20–30px), `panel-title` (16px, 14px on phones) and `page-subtitle` (14px). Keep the last one for information the title and data do not convey. Preserve units and warnings.

Use `alpha-enter` for a single 180ms reveal or `alpha-group` for the first four summary cards at 35ms intervals. Use `SlidingNumber` with a formatted string for headline updates, and render the final string directly during capture. Alpha keeps full motion regardless of system preference. Keep private amounts out of outgoing layers.

Use shadcn `scroll-fade-x scroll-fade-[12px]` on horizontal strips and `scroll-fade-y scroll-fade-[20px]` on bounded lists. Apply the mask to the scrolling element inside the frame. Avoid masking fixed actions and sticky cells. Browsers without scroll timelines keep native scrolling and clear edges.

## Responsive behavior

Use the CSS viewport width after browser zoom and display scaling. Header and content share a centered frame capped at 112rem (1792px). The defaults below assume 16px per rem.

| Layout | Viewport | Side gutters | Section gap | Panel padding |
| --- | --- | --- | --- | --- |
| Phone | Below 48rem (768px) | 8–12px plus safe-area protection | 8px | 10px |
| Laptop and narrower windows | 48rem to below 96rem | 20px | 16px | 20px |
| Wide monitor | 96rem (1536px) and up | 32px | 24px | 24px |

- Use `md` and `2xl` for page density. Use `usePhoneLayout()` when rendering depends on the phone cutoff. Let local controls wrap or use container queries for tighter spaces.
- Live uses 8, 16 and 20px gaps. Its chart stays at 232px on phones and uses 42% of the available viewport height within 300–440px on larger screens.
- The page toolbar wraps based on available room. Long filter lists scroll inside their own control. Use `min-w-0` for flexible children and let search fields shrink.
- Use `live-metrics` for four live cards. It moves from one column to two at 320px and four at 1024px. Use `@container` on the card so `metric-value` responds to its actual width.
- Below 768px the bottom tabs supplement the drawer. At 1280px the full navigation replaces the drawer. Use Tailwind breakpoints for page layout.
- Keep wide financial tables in a local scroll container. Use `var(--table-height)` for virtualized tables and max-height for shorter ones. Render EmptyState outside the table.

## Review a change

Prioritize 384 and 412px portrait and 915px landscape for the S24 Ultra, 1280, 1440 and 1512px for the MacBook, and 1920 and 2560px for monitors. Include both sides of 768 and 1536px when adjusting the shell. Resize across navigation breakpoints, tab through controls, and switch views. Verify the page itself never scrolls horizontally, final content clears the mobile tabs, and data remains readable with privacy mode on and off. Include empty data, large Indian currency values, long symbols, touch targets and interrupted transitions. Run `npm run test:layout` and the separate `node scripts/test-rebalance-ui.cjs` check with Chromium. Run `npm run lint` and `npm run build`.

The layout suite discovers route skeletons under `src/app` and renders them offline with privacy on and off. It compares populated and loading states for movers, Live rankings, dashboard summaries, the equity curve and monthly snapshots. Keep layout rules in a shared frame or table definition. When a new view needs its own geometry, add a populated fixture alongside its skeleton. Set `CHROME_PATH` if Chromium is outside `/usr/bin/chromium`.

For an automated check, start the app with test data and run `python scripts/check-layout.py --port 3000`. The optional script uses Python Playwright with system Chromium or the Playwright Chromium installation. It checks the nine navigation destinations for page overflow, a single main landmark and the expected navigation controls at the configured widths. Routes must be able to load their data, including the Screener instrument cache.
