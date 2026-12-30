# Alpha UI rework

**Status — proposed.** Start from the latest `main` and deliver the rework on `codex/alpha-ui-2`. This plan supersedes the previous migration checklist. All implementation steps are open.

The first review should show a real toolbar where actions and toggles align, a consistent heading hierarchy and fewer words above the data. Keep the dark palette, glass surfaces, financial colors, navigation, section order, charts and existing workflows. Preserve current access rules, calculations and API behavior. No Pulse mode or Storybook setup, dependencies, scripts or review steps.

## 1. Establish a clean baseline

- [ ] Before editing the UI, preserve the branch history and reconcile the branch with current `main`. The branch still contains the previous implementation. Prepare a baseline commit on this branch with the application tree from `main` and this revised plan. Review any unrelated branch work separately. Verify that the baseline diff against the recorded main SHA contains only `ALPHA_UI_PLAN.md`. Do not merge the old implementation into `main`.
- [ ] Capture Live, Portfolio, a chart toolbar, a trade dialog and a locked screen with synthetic data. Record viewport, pointer type, loaded and loading states. Use these same cases for comparison throughout the rework.
- [ ] Inventory local MUI `sx`, Tailwind and CSS overrides for heights, padding, radii and headings. Start with `src/app/system.css`, `src/app/globals.css`, `src/lib/theme.ts` and `src/components/ui/SegmentedControl.tsx`. Use the current components for the first pass. Evaluate any library migration separately after visual review.

## 2. Define shared sizes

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

## 3. Roll out by workflow

Complete each row in a separate reviewable change. Compare actual app screens against the baseline before expanding scope.

| Order | Work | Acceptance check |
| --- | --- | --- |
| 1 | Apply shared defaults to a Portfolio view toggle and adjacent action, a compact chart range and a trade dialog. | Compare computed heights, label baselines, radii and title sizes. Check a portal and an untouched route for unintended changes. |
| 2 | Update navigation and Live, including loading, empty and offline states. | Preserve the current navigation animation, scoped Live skeleton, Android safe areas and stable layouts during ticks. Verify PIN lock and unlock. |
| 3 | Align Dashboard and Portfolio titles, filters, charts, tables and rebalance dialogs. | Keep month ticks evenly spaced, historical filters accurate and sticky headers usable. Rebalance stays hidden when locked. |
| 4 | Apply the same patterns to Market, Screener and Stock. | Preserve market mood details, equal warning-row heights on touch, chart inspection, partial results and rapid symbol changes. |
| 5 | Update Snapshots, daily and weekly routes, Trades and Exits. | Check period selection, date formats, import preview, failed edits and confirmations on disposable data. Locked views keep restricted actions hidden. |
| 6 | Finish Settings, corporate actions and database views. Remove redundant styles and copy. | Verify validation, search, paging, CSV scope and retry behavior. Document any remaining sizing exceptions and their purpose. |

## 4. Review before merging

- [ ] Compare 360px, 390px, 768px and 1440px views using fine and coarse pointers. At normal text size, adjacent controls of the same size match within 1 CSS pixel. Confirm all targets remain usable at 200% zoom without clipping or page-level horizontal overflow.
- [ ] Check keyboard order, visible focus, accessible names, selected states, reduced motion and touch access to essential information. Verify loading placeholders match the loaded layout and omitted subtitles leave no gap.
- [ ] Check locked and unlocked screens after navigation and refresh. Confirm hidden values never appear in tooltips, accessible names or loading frames.
- [ ] Run `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm run build:static`. Record results, baseline issues and paired screenshots for changed routes. Verify the final diff contains only reviewed rework and supporting documentation.
