---
name: unslop
description: Review and polish Alpha screens while preserving financial semantics, visual identity and current workflows.
---

Adapted for Alpha from [Unslop by Damir Sokolovsky](https://github.com/heydamir/unslop), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Source SKILL.md blob 76652f47e0fc561cd3086a4462b9c435ccc98d15. This condensed adaptation replaces generic redesign advice with local constraints and omits media generation.

1. Read DESIGN_SYSTEM.md. Review the actual component and desktop and mobile captures using synthetic data only. Identify concrete differences before editing. Keep hierarchy, section order, controls, routes and privacy behavior.
2. Check spacing and density at card boundaries and around navigation breakpoints. Review dark surfaces, stroke weight and icon alignment. Keep all intentional gradients, tints, glass, borders and highlights. Obtain explicit approval before removing an effect.
3. Cut duplicate hints, subtitles, titles and placeholders. Retain unambiguous field names, dates, units, action names and unique explanations. Keep numbers aligned and test negative and large Indian values.
4. Compare loading and loaded geometry, line wrapping, touch controls and scroll containment. Fix shared components first.
5. Keep shimmer, pulses, entrances, counters, hover and other existing motion. Match timings by purpose. Review interrupted updates, reduced motion and static capture. Do not remove animations without explicit approval.
6. Verify before and after with Storybook and route checks. Report unresolved issues with screen, state and viewport. Do not upload captures.
