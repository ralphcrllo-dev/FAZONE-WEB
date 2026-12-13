# FA Zone: Visual & Design System (`DESIGN.md`)

## Visual World & Tokens
Matte Obsidian (`#0b0d0a` canvas, `#141712` primary surface, `#1c2019` interactive raised surface) paired with warm off-white typography (`#f5f5f4`, `#cfd5cc`, `#9aa297`), high-contrast UI borders (`rgba(255, 255, 255, 0.26)` on inputs and controls, `rgba(255, 255, 255, 0.1)` on structural hairlines), and solid Court Green (`#22c55e`) reserved strictly for primary actions, active states, and performance metrics.

## Typography
- **Single Editorial & Product Sans (`--fa-display`, `--fa-body`):** `Plus Jakarta Sans` backed by metric-adjusted `"Plus Jakarta Fallback"` (`size-adjust`, `ascent-override`, `descent-override`) to eliminate font-swap layout shift.
- **Line-Breaking & Readability:** Sentence-case headings with `text-wrap: balance`, body paragraphs capped at `<= 68ch` with `text-wrap: pretty`, and unitless `1.5` line height.
- **Numeric Precision (`--fa-mono`):** `JetBrains Mono` with `font-variant-numeric: tabular-nums` reserved strictly for vertical jump readouts, timestamps, timers, and booking/pricing figures.

## Anti-Slop & Modern Web Platform Standards
1. **Zero Decorative Noise:** No uppercase kickers/eyebrows above headings, no ornamental side accent bars, no radial ambient spotlights, no neon halo shadows, no stacked card-in-card nesting, and no hover spatial shift.
2. **Surface Discipline (`Persuade` vs `Operate`):** Marketing surfaces use editorial ruled layouts and an architectural interactive system workbench; the `#/app` PWA workspace uses clean single-level surfaces, ruled metric rows, and minimal semantic status badges.
3. **Native Web Platform Primitives:**
   - Native `<dialog>` top-layer modal (`overscroll-behavior: contain` on modal and backdrop).
   - Native `<details>` disclosure accordions with `interpolate-size: allow-keywords` progressive animation.
   - Same-Document `document.startViewTransition()` route transitions honoring `prefers-reduced-motion`.
   - Browser-themed controls (`color-scheme: dark`, `accent-color`, `::selection`, `forced-colors`) and `:user-invalid` / `:user-valid` post-interaction form validation.
