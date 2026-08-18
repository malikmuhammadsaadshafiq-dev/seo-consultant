/**
 * Dashboard design system.
 *
 * One stylesheet, inlined into the generated HTML. No CDN, no build step, no
 * external font - the file has to open correctly from a laptop with no
 * network, and it has to still look like a product an agency would put in
 * front of a paying client.
 *
 * Notes on the choices:
 *   - Colour is defined once as tokens and themed via `prefers-color-scheme`
 *     plus an explicit `[data-theme]` override, so the toggle wins in both
 *     directions.
 *   - Numbers use `font-variant-numeric: tabular-nums` throughout. Without it,
 *     figures in a column visibly jitter and the table stops reading as data.
 *   - Every interactive element has a visible `:focus-visible` ring. This is a
 *     report that gets shared, and keyboard users are part of the audience.
 *   - Contrast targets WCAG AA (4.5:1) for body text in both themes.
 */
export declare const DASHBOARD_STYLES: string;
//# sourceMappingURL=styles.d.ts.map