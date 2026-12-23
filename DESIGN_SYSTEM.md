# Alpha design system

Keep the dark canvas, translucent panels, blue-to-violet headings and colored market data. Give controls a consistent blue selected state so that green and red can communicate performance. Pair color with a sign, label or icon.

## Where to make changes

| Concern | Source | Use |
| --- | --- | --- |
| Color | [designTokens.ts](src/lib/designTokens.ts) | Literal colors feed the MUI palette and the root CSS variables. Tailwind exposes `bg-canvas`, `bg-panel`, `text-content`, `text-subdued`, `text-gain` and `text-loss`. |
| Layout and type | [system.css](src/app/system.css) | Inter, page gutters, section gaps, panel padding, control heights, radii, focus and motion preferences |
| Surfaces and effects | [globals.css](src/app/globals.css) | `glass-card`, `gradient-text`, `btn-gradient`, badges and heatmaps |
| Material UI | [theme.ts](src/lib/theme.ts) | Default buttons, fields, dialogs and Paper. Use the theme for shared changes and reserve local sx for exceptions. |
| Shared controls | [ui](src/components/ui) | SegmentedControl, EmptyState, skeletons, animated values and chart helpers |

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

Import SegmentedControl by name from `@/components/ui/SegmentedControl`, EmptyState as the default from `@/components/ui/EmptyState`, and ToggleButton from MUI. Keep selection state with the feature. Use `size="small"` for chart ranges. Give every group a descriptive accessible name.

## Responsive behavior

- The header and content share a 1400px maximum width at the default font size. Gutters grow from 12 to 24px. Use the Tailwind 4px spacing scale inside panels.
- The page toolbar wraps based on available room. Long filter lists scroll inside their own control. Use `min-w-0` for flexible children and let search fields shrink.
- Use `metrics-grid` for four live cards. It moves from one column to two at 640px and four at 1280px. Use `@container` on the card so `metric-value` responds to its actual width.
- Below 768px the bottom tabs supplement the drawer. At 1280px the full navigation replaces the drawer. Use Tailwind breakpoints for page layout, since MUI has different defaults.
- Keep wide financial tables in a local scroll container. Use `var(--table-height)` for virtualized tables and max-height for shorter ones. Render EmptyState outside the table.

## Review a change

Check 320, 390, 768, 1024, 1280 and 1440px widths. Resize across navigation breakpoints, tab through controls, and switch views. Verify the page itself never scrolls horizontally, final content clears the mobile tabs, and data remains readable with privacy mode on and off. Include empty data, large Indian currency values, long symbols, touch targets and reduced motion. Run `npm run lint` and `npm run build`.

For an automated check, start the app with test data and run `python scripts/check-layout.py --port 3000`. The optional script uses Python Playwright with system Chromium or the Playwright Chromium installation. It checks the nine navigation destinations for page overflow, a single main landmark and the expected navigation controls at all six widths. Routes must be able to load their data, including the Screener instrument cache.
