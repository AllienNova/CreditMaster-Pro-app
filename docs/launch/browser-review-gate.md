# Browser review gate (release criterion)

Implements standards 7–9 of `docs/design/CONSTITUTION.md`. A UI change is not done until every box is checked with evidence (screenshots or tool output linked in the PR).

## Viewports — render and inspect every changed page at
- [ ] 390 × 844 (phone)
- [ ] 768 × 1024 (tablet)
- [ ] 1280 × 800 (laptop)
- [ ] 1440 × 900 (desktop)

At each: no horizontal scroll, no clipped or overlapping text, no white-on-white or low-contrast content, header and footer identical to the shared system.

## Accessibility
- [ ] axe-core: zero serious/critical violations on changed pages
- [ ] Keyboard only: every action reachable, visible focus ring, no traps, skip link works
- [ ] Text contrast ≥ 4.5:1 (≥ 3:1 for ≥ 24px / bold ≥ 18.66px), checked in light and dark
- [ ] `prefers-reduced-motion: reduce` — no entrance or parallax motion; content visible without animation
- [ ] Images have meaningful alt text or `alt=""` if decorative; form inputs have labels

## Performance
- [ ] Lighthouse (mobile) Performance ≥ 90, LCP ≤ 2.5 s, CLS ≤ 0.1
- [ ] Hero/large images served via `next/image` at ≤ 200 KB (AVIF/WebP), with explicit sizes
- [ ] No more than two font families; fonts self-hosted via `next/font` with `display: swap`
- [ ] Zero console errors and zero failed network requests on public pages

## Content honesty (standard 6)
- [ ] `npm run audit:claims` passes
- [ ] Every sample number is labelled as sample/illustrative

## Critique loop (standard 9)
- [ ] Three most important remaining visual or interaction problems listed in the PR, fixed, and re-reviewed
