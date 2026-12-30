# Alpha UI 2.0 — application review and migration plan

**Review baseline** · Alpha at `359226b` on the origin/main reference available for review. This supersedes the earlier proposed plans. It covers the existing app, including the hosted Android WebView. No app changes, package installs or live data access were required for this review.

**Decision** · Keep HeroUI Free as the MUI replacement. Separate the guest access project from this UI release. Leave privacy mode and related code untouched, including verification, credentials, masking, shortcuts, eye controls, biometric UI, title behavior, lock state, timeouts, cache policy, routes and snapshot safeguards. Preserve their existing integration points when restyling shared pages. Exercise existing behavior through regression checks only. Defer any migration step that requires changing these paths. Section 6 is future scope only.

## Final review and starting conditions

**Phase 1 implementation status** · The branch now covers stages 0–7. The baseline findings and version table below describe the starting point. Use DESIGN_SYSTEM.md for current implementation guidance.

- Snapshots, Trades and Exits share report headers with their pending states. The editor retains failed saves and import previews keep the selected rows on errors. Changing files starts a fresh selection.
- Settings uses shared grid slots and form controls. Database Viewer retains server paging and search, compact mobile rows, and page CSV export. Snapshot models keep search disabled.
- MUI X date pickers, Data Grid and the direct Framer Motion dependency are gone. Motion supplies its runtime. Keep Storybook, NumberFlow, ESLint, MUI Core, icons, Next integration and Emotion. ESLint limits MUI to the existing provider, theme, Live, Settings and biometric files.
- The synthetic Operations stories exercise two time zones, save failure and retry, import exclusions, delayed search, paging and CSV. Device biometrics, broker connections and real portfolio mutations remain outside these checks. Phase 2 stays separate.

### Original starting conditions

1. **Isolate the build.** Base this branch on the reviewed main revision above. Use its own node_modules, generated Prisma client, .next output, caches and synthetic data. Do not link the original checkout’s dependencies or copy production credentials. Establish a reproducible baseline before upgrading UI packages.
2. **Resolve the Node mismatch first.** The locked Capacitor CLI requires Node 24 or newer. The Android workflow reads .nvmrc, currently 22. Use current Node 24 LTS for the worktree and align .nvmrc, UI CI and Android build before depending on Android validation. Two automation workflows independently specify 22. Test their dependency installation and align their runtime in a separate tooling change without running scheduled jobs against real accounts. Verify the hosted deployment runtime before rollout.
3. **Prove the baseline.** Run npm ci with the committed lockfile and the postinstall bridge enabled, generate the Prisma client, then run lint, no-emit typecheck and npm run build. Record any pre-existing failures, including fonts or environment setup. Use fixture-backed routes for visual checks. Mock external providers at the server boundary so initial server data, client refresh and streamed sections agree. Prevent test fixtures from being enabled in production.
4. **Prove coexistence before scaling.** Run the stage 1 sample in both Storybook and the actual Next.js page, with legacy MUI providers mounted. Compare token values, portal styling, number formatting, focus and touch sizing. Collect initial route weight with the pilot flag in both states, and confirm unused implementations stay out of initial chunks. Keep the previous route available until the pilot meets the checks.
5. **Respect the privacy freeze.** In mixed files such as Header and LivePageClient, change only unrelated component presentation. Review diffs for unchanged visibility branches, shortcuts, biometric imports, preview and share behavior. Keep a file-specific exception list for dependencies still required. Phase 1 ends with zero unaccounted legacy imports. Removing every MUI dependency is a Phase 2 exit condition.

## Package policy and registry snapshot

Use the **latest compatible stable release at the start of each migration stage**. This includes major releases when supported. Recheck npm's latest tag and release notes before adoption. The versions below record the review, not permanent caps. Exclude prereleases by default. Commit the tested lockfile and reproduce it with npm ci. Never use floating latest versions in CI. Keep unrelated backend packages and libraries scheduled for removal out of the UI upgrade.

- Upgrade React and React DOM as a pair. Align Next, its ESLint config and bundle analyzer. Align HeroUI React and styles, Tailwind and PostCSS plugin, Storybook core and addons, and Motion with its resolved Framer Motion dependency. Use the APIs for the selected major versions, especially TanStack Table v9.
- **Known exception**. eslint-config-next 16.5.3 declares TypeScript >=4.8.4 and <6.1.0. Alpha builds with 7.1.2 and supplies 6.0.2 to lint tooling through its typescript6 alias and postinstall script. Retain that bridge until native support is confirmed. Test clean installation, resolved compiler paths, full lint, typecheck and production build before removing it.
- Alpha enables legacy-peer-deps in .npmrc. Check peers explicitly, including HeroUI's React Aria and date packages, Storybook's Vite integration and all required transitive peers. A successful install alone does not verify compatibility. Use Node versions supported by the actual local and CI tools. If the newest release fails, select the newest working stable version, record the precise incompatibility and retest at the next stage.
- For Animate UI, Motion Primitives and Unslop, review the latest upstream stable source or maintained revision at adoption. Pin the revision and retain attribution. Check adapted imports, visual parity and tests before updating. For the existing Python Playwright runner, pair the current supported stable Python package with its matching Chromium build.
- Re-run affected component stories, responsive and privacy tests, bundle comparison and Android checks after upgrades. Keep Oxlint benchmark-only until it meets the adoption criteria.

### Versions checked against the npm registry

A dash indicates a package absent at the top-level lockfile path. Of 32 checked packages, all 18 with existing top-level entries matched npm latest. These checks cover published metadata and overlapping peer ranges, not an installed trial of the proposed stack.

| Package | Alpha lock | npm latest |
|---|---|---|
| `next` | 16.5.3 | 16.5.3 |
| `react` | 19.3.1 | 19.3.1 |
| `react-dom` | 19.3.1 | 19.3.1 |
| `@heroui/react` | — | 3.2.9 |
| `@heroui/styles` | — | 3.2.9 |
| `react-aria` | — | 3.54.0 |
| `react-aria-components` | — | 1.23.0 |
| `@internationalized/date` | — | 3.12.4 |
| `tailwindcss` | 4.3.5 | 4.3.5 |
| `@tailwindcss/postcss` | 4.3.5 | 4.3.5 |
| `motion` | — | 15.0.3 |
| `framer-motion` | 15.0.3 | 15.0.3 |
| `@number-flow/react` | — | 0.6.2 |
| `lucide-react` | — | 1.96.0 |
| `@tanstack/react-table` | — | 9.3.8 |
| `react-virtuoso` | 4.18.28 | 4.18.28 |
| `date-fns` | 4.4.0 | 4.4.0 |
| `recharts` | 3.11.3 | 3.11.3 |
| `@nivo/core` | 0.99.0 | 0.99.0 |
| `@nivo/pie` | 0.99.0 | 0.99.0 |
| `@nivo/treemap` | 0.99.0 | 0.99.0 |
| `lightweight-charts` | 5.4.0 | 5.4.0 |
| `storybook` | — | 11.1.2 |
| `@storybook/nextjs-vite` | — | 11.1.2 |
| `@storybook/addon-docs` | — | 11.1.2 |
| `vite` | — | 8.4.6 |
| `eslint` | 10.17.0 | 10.17.0 |
| `eslint-config-next` | 16.5.3 | 16.5.3 |
| `eslint-plugin-react-hooks` | 7.1.1 | 7.1.1 |
| `typescript` | 7.1.2 | 7.1.2 |
| `@next/bundle-analyzer` | 16.5.3 | 16.5.3 |
| `oxlint` | — | 1.100.0 |

## 1. Decisions that carry through every release

- Keep dark mode only. Preserve page hierarchy, section order, grouping, controls, destinations, financial meanings, chart positions and workflows. Allow spacing, dimensions, typography, wrapping, stacking and breakpoints to change for consistency and mobile use.
- Keep all intentional colors, gradients, glass, blur, tinted cards, icon fills, shadows, borders, hover feedback, shimmer, live pulses, count-ups, chart transitions and reveals. Preserve their triggers and direction. Standardize timing by purpose. Removal requires explicit approval.
- Preserve Alpha's actual palette as the starting point. Use subtle rounded corners and low-contrast borders. Remove redundant labels, subtitles, hints, placeholders and tooltips. Retain unique units, dates, financial definitions, validation, meaningful action names and warnings. Preserve current keyboard and reduced-motion behavior.
- No paid UI, hosting or design-review dependency. Keep business logic, permissions, APIs, market calculations, data subscriptions and query semantics outside the design system.

## 2. Findings from the current app

Locations below are relative to the repository. A risk is a path to test, not a claim that it has been observed in production.

| Priority | Evidence | Change and acceptance check |
|---|---|---|
| First | `src/app/system.css:2–24,133–150` and published HeroUI styles 3.2.9 share ten theme variables and ten Tailwind color aliases. Alpha uses muted for a raised surface and accent for selection. Identical names do not establish identical meaning. | Give Alpha tokens explicit names and map vendor roles deliberately. Compare computed colors in a legacy pane, a new control and a portaled dialog after both CSS systems load. |
| High | `src/app/globals.css:32–44` applies coarse-pointer minima to native controls with MUI-specific exclusions. `src/app/system.css:460–498` overrides mobile density. | Apply touch dimensions to the visible control or wrapper. Verify hidden inputs, switches, date fields, header actions and table icons on a coarse pointer. Keep MUI exclusions until the last legacy control retires. |
| High | `src/app/providers.tsx:4–40` supplies MUI cache, theme, reset and Motion prop validation. The direct import of @emotion/is-prop-valid relies on a transitive dependency. | Inventory reset and font effects before removing CssBaseline. Declare the prop validator directly while used, or remove only after a prop-forwarding test. Preserve provider order and mounted global toasts. |
| High | Three number implementations serve different purposes. `src/components/live/LiveValue.tsx` counts up, `src/components/live/AnimatedNumber.tsx` flashes direction, and `src/components/ui/AnimatedNumber.tsx` interpolates manually. Live initial completion depends on two privacy-gated fields. | Consolidate formatting and animation inside existing display branches. Keep current masking and completion behavior intact. |
| Deferred | LiveDataContext handles both session state and price subscriptions. | Profile only. Leave the provider and subscribers unchanged until the guest phase. |
| High | `src/app/loading.tsx`, Dashboard dynamic chart fallbacks and `src/components/ui/TableSkeleton.tsx` repeat structures, sizes or column counts. Markets also streams independent sections. | Share the real layout for route loading, Suspense, dynamic imports and local loading. Preserve independent streaming and InViewChart deferral. Test route navigation as well as first paint. |
| Medium | `src/components/layout/Header.tsx:37` and `MobileBottomNav.tsx:16` independently declare routes. `scripts/check-layout.py` hardcodes nine routes and two thresholds. | Define destinations once with desktop, drawer and bottom-tab membership. Preserve five bottom tabs, route matching, haptics, existing prefetch behavior and the Market Mood icon. Derive shell tests from the same thresholds and assert expected destinations independently. |
| Medium | `src/lib/mobile.ts:132–149` checks history or exits. `MobileAppHandler.tsx` acquires asynchronous listeners. | Give dismissible overlays first chance at Android Back, followed by existing history and exit behavior. Preserve unsaved-form guards. Dispose listeners even if setup resolves after unmount. Validate stacked dialogs, keyboard, pull-to-refresh and resume. |
| Medium | `src/components/live/LiveStockDynamicsTable.tsx:605–611` repeats one volume explanation on three nested elements. Contributor card and modal each define signed currency formatting. | Keep the volume definition once at its owning header. Share signed INR and compact formats. Remove only duplicate wording. Distinguish public market prices from private holdings. |

### What to consolidate and what to leave alone

| Area | Single owner | Boundaries |
|---|---|---|
| Theme and effects | Existing design tokens, root CSS variables and Tailwind mappings | Derive chart literals from the same palette. Preserve individual chart series and data scales. |
| Numeric and date presentation | Extend `src/lib/format.ts` and existing IST helpers | Keep formatting usable without React in titles, canvas, tooltips and exports. Keep sorting and calculations numeric. |
| Components | Extend `src/components/ui` with controls, finance, surfaces, overlays, motion and loading | Use named exports or narrow entrypoints so importing a button cannot pull in tables, charts or all icons. Avoid an abstraction for each HTML tag. |
| Navigation and responsive behavior | One destination registry and one breakpoint source | Keep CSS authoritative for layout. Use matchMedia for behavior that truly needs JS. Keep export-resolution decisions separate from layout thresholds. |
| Live state | Existing provider and stream owner | Keep server bootstrap, latest-tick batching, manual refresh, subscriptions, query keys and invalidation intact. |
| Toasts and dialogs | Shared presentation primitives | Keep biometric, connection and import state with existing controllers. Preserve retry, deduplication, error severity and haptic behavior. |
| Tables | One column definition per table, shared cell renderers and density tokens | Native table by default. Use TanStack Table for the database viewer and other proven needs. Retain Virtuoso and existing sorting where working. |
| Charts | Shared panel, scale, tooltip and loading contracts | Keep Recharts, Nivo and Lightweight Charts for this migration. Preserve axis spacing, time domains, interactions and lazy loading. |

## 3. Implementation contracts

### Theme and mobile sizing

1. Keep the root dark class before hydration, set color-scheme dark and use the same canvas in portals, browser theme color, Android system bars, Storybook and exports. Do not add a theme switcher. Capture existing tokens and visual effects as stories before editing them.
2. Make Alpha's source tokens independent of vendor names. Maintain temporary aliases for existing utilities. Explicitly map the overlapping roles background, foreground, accent, accent-foreground, muted, border, radius, success, success-foreground and warning. Review Tailwind aliases separately, including overlay. Declare CSS layer order and check shared portal roots. Avoid global vendor resets that override legacy pages.
3. Use Inter and tabular digits. Start with 12/16/24px page gutters, 12/16/20px panel padding, 16/20/24px section gaps on phone/tablet/desktop. Use 6/8/12/16px radii for compact controls, inputs, panels and dialogs. Keep intentional pills and circles. Use 44px touch areas and compact desktop controls. Preserve density in tables.
4. Start with the current 768px bottom-tab and 1280px full-navigation thresholds. Use 480, 640, 768, 1024, 1280 and 1536px as shared responsive steps. Use available container width for cards. Adjust thresholds at confirmed content-fit failures and update the shared definition and tests together. Maintain safe-area and final-item clearance in the existing scroll container.

**Baseline correction.** LiveStatsCards uses .live-metrics in src/app/system.css. At the default root font size it renders one column below 320px, two from 320px and four from 1024px. DESIGN_SYSTEM.md describes a different grid. Record actual renders at 319/320/321 and 1023/1024/1025px. Update the guide with the implemented behavior when migrating Live. Treat later responsive improvements as intentional changes to be reviewed with the existing card order preserved.

### Financial presentation within existing visibility rules

- Use a typed display policy for currency, decimal, percentage points, ratio, counts and compact INR. Declare units at the caller. An input of 1.25 percentage points displays 1.25%, while a ratio of 0.0125 displays 1.25%. Preserve existing plus signs, arrows, rounding, zero rules and lakh/crore grouping. Distinguish missing, invalid, zero and loading.
- Adopt @number-flow/react broadly for changing visible metrics, equity, NAV, P&L, XIRR, returns, breadth, rankings, indices, stock quotes, summaries and selected chart values. Preserve first-load count-ups where present. Test latest-value interruption and negative crossings. Keep static output for snapshots and reduced motion. Use a separate flash layer in busy or recycled rows, keyed by instrument. Profile representative lists before enabling per-row digit rolling.

### Shared rendering and automatic skeletons

- Keep one presentation tree per page. Routes, client loaders and Suspense fallbacks reuse that tree or the same section component. Use a discriminated state of loading, ready with data and a refreshing flag, empty, or failed with retry. Cached content stays rendered during refresh and a refetch failure. Pass state explicitly through server boundaries and use local loading context within client subtrees.
- Keep visible static labels, real grid markup, card chrome, spacing, responsive rules, table columns and chart bounds in that shared tree. Replace only data leaves with height-aware placeholders. Share a value slot for all metrics so adding a field includes its loading state. Never require fake holdings, hidden real data, DOM cloning or a second layout manifest.
- The parent chart frame owns height and aspect ratio. Preserve InViewChart and forceVisible for exports. Pending code, network and in-view states fill that frame. Mount heavy children only when ready. Reserve known dimensions for conditional regions. Avoid a permanently empty chart when Live has fewer than two history points.
- Tables use real columns, visibility, alignment and density to derive placeholders. Fill the viewport from row height and use a bounded default for unconstrained lists. Test an added column and an added metric against both states. Unknown row counts, wrapping text and conditional content cannot be predicted exactly.
- Remove each old fallback and its duplicated dimensions in the same change that migrates its final caller. Leave loading entrypoints thin. Do not import loaded client controllers into route fallbacks or create circular imports.

### Motion, visual polish and copy

- HeroUI Free owns styled controls and interaction behavior. Adapt freely licensed Animate UI implementations throughout icons, switches, toggles, tabs, buttons, overlays and feedback. Use Motion Primitives extensively for selection backgrounds, search, connected dialogs, disclosures, list transitions, panel changes and reveals. Keep one owner per animated property. Keep existing interactions on both desktop and touch.
- Use one compatible Motion runtime. The published motion 15.0.3 package depends on framer-motion 15.0.3, the installed version. Migrate to motion/react as source is touched, deduplicate the lockfile, and verify the client chunks before removing the old direct declaration. Preserve MotionConfig and the existing prop validator until verified. Do not introduce Radix or Base UI application-wide through copied examples.
- Centralize timing by purpose. Start at 80ms press, 120ms hover, 180ms selection, 240ms overlays, 320ms reorder, 400ms reveal, 50ms stagger, 400–600ms rolling metrics, 600–800ms initial count-up, 2s live pulse and 3s metric shimmer. Preserve distinctive flash and chart behavior. Keep CSS transitions for simple effects. Stop unnecessary offscreen work and resume without replaying old data. Keep screenshot and reduced-motion overrides.
- Install a reviewed, pinned project copy of [Unslop](https://github.com/heydamir/unslop) with attribution to Damir Sokolovsky, source, CC BY 4.0 license and modification notes. Use it to review screenshots with synthetic data. Apply Alpha's preservation rules first. Skip external generation and promotional video workflows. Human review decides subjective copy and effects. Never auto-delete color or motion.

## 4. Phase 1 — delivery order and acceptance

| Stage | Work | Exit evidence |
|---|---|---|
| 0. Baseline | Capture synthetic fixtures, screen structure, visual effects and performance. | Baseline screenshots and route matrix. No privacy changes. |
| 1. Validate integration | Add the dark token adapter, HeroUI Free, Storybook, Motion and NumberFlow. Prove one segmented control, cost metric, chart frame, dialog with date input and virtualized row. | No style bleed to untouched pages. Dark first paint, nested overlays, touch targets, rolling INR and static exports work. A single Motion implementation resolves. |
| 2. Live and shared shell | Consolidate destinations, non-privacy controls and motion. Migrate Live without rearranging cards. Replace the loading tree, preserve the /live redirect, current title behavior and existing Android actions. | Side-by-side phone and desktop review in open, pre-open, closed, offline and locked states. Test fast ticks and interrupted captures. |
| 3. Dashboard and Portfolio | Migrate shared ranges, charts, contributors, current and historical tables, reconciliation and rebalance dialogs. Keep the recent evenly spaced dashboard month ticks. | Verify INR, historical filtering, sticky headers, scrolling, long symbols, empty data, privacy and both loading modes. |
| 4. Markets, Screener and Stock | Preserve independent streaming, breadth, mood, heatmaps, scoring, ranking, stock search, charts and stock detail routes. | Partial results remain usable. Switching symbols or filters rapidly cannot show stale results. Test chart hover, stock routes, no history and missing symbols. |
| 5. Snapshots, Trades and Exits | Reuse snapshot tabs and daily, weekly and monthly tables including standalone routes. Migrate import preview, editing, deletion, filters and confirmations. | Keep dd/MM/yyyy inputs and existing API values. Round-trip dates in IST and non-IST device zones. Test duplicates, cancelled edits, mutation errors, retry and invalidation on disposable data. |
| 6. Settings, corporate actions and database | Migrate forms, statuses, errors and final grid. Preserve custom search, disabled search for snapshot models, stale-request protection, compact mode, CSV and page sizes 20/50/100. | Verify UI page 0 requests API page 1, model change resets page, out-of-order replies are ignored and exported values match existing scope. |
| 7. Retire unused code | Remove only unused dependencies and migrated fallbacks. Retain BiometricSetupModal, BiometricToast, privacy controls and their MUI, theme, provider, CSS and icon dependencies. | Record remaining dependencies. Finish MUI removal after the separate guest release and parity checks. |

Release small reversible changes by route. Keep temporary old and new views behind a single selection at the composition boundary during the Live pilot. Mount only the selected view. Share data owners, avoid duplicate streams and retire the switch after parity. Roll back a route if privacy, financial values, navigation or sharing regress. Avoid premium templates and changes to API contracts, database schema or financial algorithms.

## 5. Verification and maintenance

**Development and CI**

- Use Storybook with the exact app CSS, fonts and dark tokens, fixture providers and no real market connections. Cover surfaces, states, loading, copy, motion, time controls, rapid changes, privacy, responsive dimensions and export. Keep all Storybook tooling outside the production dependency graph.
- Keep ESLint 10. Add content caching locally and uncached CI validation. The earlier 86.8s and 47.9s runs differed in compiler checks and cache settings. The 4.5s run had no changes. Treat these as observations. Compare three like-for-like runs and diagnostic identities before removing the standalone compiler rule. Review StockChartModal.tsx:94 first. Benchmark Oxlint second and add it only for at least 2× faster changed-file feedback without losing mandatory checks. Defer Biome.
- Start with restricted imports, existing-rule configuration and a decreasing file/rule baseline. Add tested rules only for deterministic violations such as repeated literal copy and raw durations. Use CSS checks for token escapes and rendering tests for geometry. Allow documented chart, positioning and virtualization exceptions. Enforce dark-only and component boundaries without flagging intentional color effects.
- Provide npm scripts for cached lint, full lint, design checks, typecheck, Storybook dev/build, layout, visual, skeleton and bundle analysis. Reuse the existing Python Playwright runner for route checks. Add CI with synthetic fixtures, fixed locale, timezone, clock, viewport and loaded fonts. Keep screenshots local or private. Never use production portfolios in baselines. Update DESIGN_SYSTEM.md and project agent guidance together.

**Test matrix**

- Cover all nine main destinations plus /live, /actions, /db, /daily, /weekly and /stock/[symbol] with valid and unknown symbols. Check 320, 360, 390, 430, 480, 640, 768, 1024, 1280, 1440 and 1920px, plus immediately around active boundaries. Assert one main landmark, no page overflow, usable local scroll, correct nav membership, final-item clearance and dark portals under light and dark OS preferences.
- Compare old and new **structure** for section order and grouping. Compare new **loading and settled geometry** for deterministic boxes within 2 CSS px at the same viewport. Check conditional content independently. Review screenshots with frozen motion plus separate real-time interaction tests, including hover, tap, overflow, keyboard, rapid navigation and reduced motion.
- Simulate lost connectivity, slow chart chunks, stale queries, expired privacy sessions, cross-tab lock, stream reconnect, large signed values, nulls and zero. Run real Android checks for safe areas, gestures, Back, resume, haptics, biometric flows and native share. The Android workflow currently loads the hosted app, so web releases affect those users immediately.
- Track compressed initial route JS and CSS, async chart chunks, repeated render counts, memory, interaction latency and dropped frames on the same fixtures and hardware. Measure and explain Phase 1 deltas against the original baseline with both provider stacks still present. Repeat after the last legacy provider retires in Phase 2. Target no final initial-JS regression, CLS below 0.1 and INP below 200ms where measurable. Keep all intentional effects and report any unresolved cost before changing visual intent.

**Review limits** · This review used source inspection, the earlier lint observations, the installed TypeScript checker and published package metadata. The original checkout at this revision passed TypeScript with emit and incremental writes disabled. Runtime CSS behavior, exact bundle savings, snapshot races and device performance still require the integration tests above. No production benchmark, live visual audit or Android run is claimed.

## 6. Phase 2 proposal — Alpha Pulse and full access

**First batch.** Internal server readers project Live, Market and Dashboard into explicit field lists. Missing quotes suppress weights and never fall back to purchase prices. Synthetic tests compare portfolios scaled by 100×. The existing Live export checks for relock during capture and the summary hides cost details while masked. No Pulse routes are enabled. Owner data still reaches the current client. Server authorization, cache isolation and route checks remain prerequisites for rollout.

**Decisions before route changes.** Confirm the outer audience, Pulse URL naming, full Live URL, idle timeout and background lock behavior before changing routes. The proposed defaults follow. Exact percentage weights are approved. The current privacy mode remains a visibility control and still loads portfolio amounts during Phase 1.

**Why separate** · This changes who may retrieve data. A navigation menu alone leaves server responses, query caches and exports unchanged. Separating the work permits independent review and rollback. Prioritize it as the next release before relying on Alpha in public. The cost is temporary MUI coexistence and revisiting the three pages.

### Experience

- Default / redirects to /pulse (Live). The other guest destinations are /pulse/market and /pulse/dashboard. Keep /live as a redirect to guest Live. Proposed full Live path is /live/full. Existing full /market and /dashboard, all other app pages and stock details require owner access. Show three links plus Unlock. Protected actions or deep links prompt and return to a validated internal destination. Cancel or failure stays in guest.
- Reuse the six-digit passcode and WebAuthn platform passkeys through /api/access. The OS chooses fingerprint, Touch ID or another supported verifier. Preserve passcode fallback, rate limits and owner-only enrollment. Fail closed if unconfigured. Guest URLs always return guest data even when another tab is unlocked.
- Proposed office defaults for later confirmation: require fresh verification for full view in a new tab, relock after five minutes idle or immediately on background, and provide an explicit Lock action. Shield private content before restoring hidden tabs, WebViews or history entries. Handle OS authentication prompts separately. Enforce expiry server-side, synchronize lock across tabs and never display cached full data on network failure. Revisit the current 12-hour restoration rule.
- Guest means no owner unlock. Preserve any outer site restrictions. If the deployment is public, anyone with the URL could see holding names. Confirm that audience or restrict site access to trusted viewers or devices before enabling guest.

### Proposed data policy

| Guest screen | Show | Omit or replace |
|---|---|---|
| Live | Holding names, exact portfolio weights (%), LTP, per-share and percentage changes, market status, breadth and movers | No quantities, position values, portfolio rupee P&L or contributions. Size heatmap tiles by server-computed weight percentages. Allow sorting and tooltips by weight. |
| Markets | Public prices, indices, changes, breadth and sector statistics | Exclude personal overlays and owner-only actions. |
| Dashboard | Exact allocation weights, percentage returns, XIRR, CAGR, drawdown, benchmarks and performance rebased to 100 | Omit actual NAV levels, equity, cash flows, rupee axes, costs, fees and absolute position values. Compute normalized series on the server. |

Pulse deliberately reveals holdings and their exact relative allocations. Compute weights server-side and send only percentages. If the total is zero, show unavailable weights. Knowing one holding’s quantity and price alongside its exact nonzero weight can reveal the portfolio total. Avoid combining currency amounts and percentages that enable back-calculation. Disable guest export and share until a guest-only renderer passes the same checks.

### Implementation and verification

1. The current root and dashboard server pages fetch full initial data. Live includes quantity, currentValue, totalEquity and dayGain. The heatmap sizes tiles by currentValue. QueryProvider persists holdings, mappings and contributors. Build server-side guest projections with explicit allowed fields, separate providers and query keys. No private preload, prefetch or full stream. Never send full data and filter it in the browser.
2. Require server authorization before protected rendering, reads, actions, refresh, mutation, streaming and downloads. Require verified per-tab entry before delivering owner data even with a shared cookie. Use a data-free unlock shell for deep links. Keep existing broker callback and scheduler authentication separate. Block shared caching of personal responses. Purge legacy persisted owner data at transition and avoid future owner persistence in guest.
3. Preserve the Phase 1 route and data contracts until the Pulse routes, stream, navigation, stock links, redirects and browser title are ready to switch together. Reuse presentation components with guest-specific inputs. Omit unavailable fields altogether. Prevent masked flashes or placeholders encoding digit counts. Resolve the findings below. Retire legacy privacy UI after parity.
4. Compare two synthetic portfolios with identical symbols, weights and returns but a 100x difference in capital. Guest outputs should match apart from timestamps and nondeterministic IDs. Check HTML, hydration data, network, storage, heatmaps, ordering, titles, previews and exports. Test direct navigation, failed and cancelled authentication, fresh tab with valid cookie, relock, expiry, history restoration, offline resume, Android and PIN fallback.

### Privacy fixes and verification

| Status | Original finding | Verification |
|---|---|---|
| Fixed | `SummaryCards.tsx` masks the cost text but always formats the real amount in the title when the cost row is present. | Remove the redundant title or construct it only from unmasked display data. With a cost difference above ₹1, lock and hover the row. The amount must be absent from visible text, title, labels, rendered numeric layers and tooltips. |
| Browser lock covered, native checks pending | `LivePageClient.tsx` captures after timed waits, stores a PNG preview and can share it again. No privacy change invalidates that preview in this component. | Invalidate captures and unmount previews synchronously on lock or session expiry. Recheck immediately before handing the image to the OS. Test lock during capture, preview and retry. Already shared files cannot be recalled. |
