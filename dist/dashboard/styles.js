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
export const DASHBOARD_STYLES = `
:root {
  color-scheme: light dark;

  /* Neutrals */
  --bg: #f7f8fa;
  --surface: #ffffff;
  --surface-2: #fbfbfd;
  --surface-hover: #f4f5f8;
  --border: #e4e6ec;
  --border-strong: #d2d5de;
  --text: #14161c;
  --text-secondary: #565b69;
  --text-muted: #838a99;

  /* Brand */
  --accent: #4f46e5;
  --accent-soft: #eef0ff;
  --accent-text: #4338ca;

  /* Semantic */
  --positive: #0f9d63;
  --positive-soft: #e6f6ef;
  --warning: #c2740a;
  --warning-soft: #fdf3e3;
  --negative: #d5384f;
  --negative-soft: #fdecef;
  --neutral: #6b7280;

  /* Priority */
  --critical: #d5384f;
  --high: #de6b1f;
  --medium: #b08a12;
  --low: #6b7280;

  --radius: 12px;
  --radius-sm: 8px;
  --shadow: 0 1px 2px rgba(18, 20, 28, 0.04), 0 4px 12px rgba(18, 20, 28, 0.04);
  --shadow-lg: 0 2px 4px rgba(18, 20, 28, 0.05), 0 12px 32px rgba(18, 20, 28, 0.08);

  --font: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
    --bg: #0b0d12;
    --surface: #14171f;
    --surface-2: #171b24;
    --surface-hover: #1c212b;
    --border: #262b36;
    --border-strong: #333947;
    --text: #eef0f5;
    --text-secondary: #a8b0c0;
    --text-muted: #79828f;

    --accent: #8b85f5;
    --accent-soft: #1e1f3d;
    --accent-text: #a5a0ff;

    --positive: #34d399;
    --positive-soft: #0d2b21;
    --warning: #fbbf24;
    --warning-soft: #2b2210;
    --negative: #fb7185;
    --negative-soft: #2e1418;
    --neutral: #8b94a3;

    --critical: #fb7185;
    --high: #fb923c;
    --medium: #fbbf24;
    --low: #8b94a3;

    --shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 4px 12px rgba(0, 0, 0, 0.25);
    --shadow-lg: 0 2px 4px rgba(0, 0, 0, 0.35), 0 12px 32px rgba(0, 0, 0, 0.4);
  }
}

:root[data-theme='dark'] {
  --bg: #0b0d12;
  --surface: #14171f;
  --surface-2: #171b24;
  --surface-hover: #1c212b;
  --border: #262b36;
  --border-strong: #333947;
  --text: #eef0f5;
  --text-secondary: #a8b0c0;
  --text-muted: #79828f;
  --accent: #8b85f5;
  --accent-soft: #1e1f3d;
  --accent-text: #a5a0ff;
  --positive: #34d399;
  --positive-soft: #0d2b21;
  --warning: #fbbf24;
  --warning-soft: #2b2210;
  --negative: #fb7185;
  --negative-soft: #2e1418;
  --neutral: #8b94a3;
  --critical: #fb7185;
  --high: #fb923c;
  --medium: #fbbf24;
  --low: #8b94a3;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 4px 12px rgba(0, 0, 0, 0.25);
  --shadow-lg: 0 2px 4px rgba(0, 0, 0, 0.35), 0 12px 32px rgba(0, 0, 0, 0.4);
}

*, *::before, *::after { box-sizing: border-box; }

body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font);
  font-size: 15px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

h1, h2, h3, h4 { margin: 0; font-weight: 600; letter-spacing: -0.015em; line-height: 1.25; }
h1 { font-size: 1.35rem; }
h2 { font-size: 1.05rem; }
h3 { font-size: 0.95rem; }
p { margin: 0; }
a { color: var(--accent-text); text-decoration: none; }
a:hover { text-decoration: underline; }

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 4px;
}

.visually-hidden {
  position: absolute; width: 1px; height: 1px;
  padding: 0; margin: -1px; overflow: hidden;
  clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}

/* --------------------------------------------------------------------- */
/* Layout                                                                 */
/* --------------------------------------------------------------------- */

.shell { max-width: 1240px; margin: 0 auto; padding: 0 24px 72px; }

.topbar {
  position: sticky; top: 0; z-index: 20;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: saturate(180%) blur(12px);
  -webkit-backdrop-filter: saturate(180%) blur(12px);
  border-bottom: 1px solid var(--border);
  margin-bottom: 28px;
}
.topbar-inner {
  max-width: 1240px; margin: 0 auto; padding: 14px 24px;
  display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.brand-mark { flex: none; width: 30px; height: 30px; }
.brand-text { min-width: 0; }
.brand-title { font-size: 0.95rem; font-weight: 650; letter-spacing: -0.015em; }
.brand-sub {
  font-size: 0.78rem; color: var(--text-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.topbar-spacer { flex: 1 1 auto; }
.topbar-actions { display: flex; align-items: center; gap: 8px; }

.icon-button {
  display: inline-flex; align-items: center; justify-content: center;
  width: 34px; height: 34px; border-radius: var(--radius-sm);
  border: 1px solid var(--border); background: var(--surface);
  color: var(--text-secondary); cursor: pointer; transition: background 120ms, color 120ms;
}
.icon-button:hover { background: var(--surface-hover); color: var(--text); }

/* --------------------------------------------------------------------- */
/* Cards                                                                  */
/* --------------------------------------------------------------------- */

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.card-head {
  display: flex; align-items: baseline; justify-content: space-between;
  gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--border);
}
.card-head h2 { display: flex; align-items: center; gap: 8px; }
.card-body { padding: 20px; }
.card-note { font-size: 0.8rem; color: var(--text-muted); }

.section { margin-bottom: 28px; scroll-margin-top: 80px; }
.section-title {
  display: flex; align-items: center; gap: 10px;
  margin: 0 0 14px; font-size: 0.78rem; font-weight: 650;
  text-transform: uppercase; letter-spacing: 0.07em; color: var(--text-muted);
}
.section-title::after {
  content: ''; flex: 1 1 auto; height: 1px; background: var(--border);
}

.grid { display: grid; gap: 16px; }
.grid--kpi { grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
.grid--split { grid-template-columns: minmax(0, 320px) minmax(0, 1fr); align-items: start; }
.grid--two { grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); }

@media (max-width: 880px) {
  .grid--split { grid-template-columns: minmax(0, 1fr); }
  .shell { padding: 0 16px 48px; }
  .topbar-inner { padding: 12px 16px; }
}

/* --------------------------------------------------------------------- */
/* KPI cards                                                              */
/* --------------------------------------------------------------------- */

.kpi { padding: 16px 18px; }
.kpi-label {
  font-size: 0.72rem; font-weight: 600; text-transform: uppercase;
  letter-spacing: 0.06em; color: var(--text-muted);
}
.kpi-value {
  margin-top: 6px; font-size: 1.75rem; font-weight: 640;
  letter-spacing: -0.03em; font-variant-numeric: tabular-nums;
}
.kpi-foot { margin-top: 6px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.kpi-delta {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 0.8rem; font-weight: 600; font-variant-numeric: tabular-nums;
}
.kpi-delta--up { color: var(--positive); }
.kpi-delta--down { color: var(--negative); }
.kpi-delta--flat { color: var(--text-muted); font-weight: 500; }

.sparkline { width: 88px; height: 28px; overflow: visible; }
.sparkline--up path { stroke: var(--positive); }
.sparkline--down path { stroke: var(--negative); }

/* --------------------------------------------------------------------- */
/* Health                                                                 */
/* --------------------------------------------------------------------- */

.gauge { width: 100%; max-width: 210px; display: block; margin: 0 auto; }
.gauge-track { stroke: var(--border); }
.gauge-fill--excellent { stroke: var(--positive); }
.gauge-fill--good { stroke: var(--accent); }
.gauge-fill--fair { stroke: var(--warning); }
.gauge-fill--poor { stroke: var(--negative); }
.gauge-score {
  font-size: 46px; font-weight: 660; fill: var(--text);
  letter-spacing: -0.04em; font-variant-numeric: tabular-nums;
}
.gauge-grade { font-size: 11px; font-weight: 650; fill: var(--text-muted); letter-spacing: 0.12em; }
.gauge-meta { font-size: 11px; }
.gauge-delta--up { fill: var(--positive); font-weight: 600; }
.gauge-delta--down { fill: var(--negative); font-weight: 600; }
.gauge-delta--flat { fill: var(--text-muted); }

.category-list { display: flex; flex-direction: column; gap: 14px; }
.category { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; }
.category-name { font-size: 0.86rem; font-weight: 550; }
.category-score {
  font-size: 0.86rem; font-weight: 620; font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
.category-bar-wrap { grid-column: 1 / -1; }
.category-explain { grid-column: 1 / -1; font-size: 0.79rem; color: var(--text-muted); }

.score-bar {
  height: 6px; border-radius: 999px; background: var(--border);
  overflow: hidden;
}
.score-bar--unmeasured {
  background: repeating-linear-gradient(
    -45deg, var(--border), var(--border) 4px, transparent 4px, transparent 8px
  );
}
.score-bar-fill { height: 100%; border-radius: 999px; transition: width 400ms ease; }
.score-bar-fill--excellent { background: var(--positive); }
.score-bar-fill--good { background: var(--accent); }
.score-bar-fill--fair { background: var(--warning); }
.score-bar-fill--poor { background: var(--negative); }

/* --------------------------------------------------------------------- */
/* Charts                                                                 */
/* --------------------------------------------------------------------- */

.chart-figure { margin: 0; }
.chart-caption {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; flex-wrap: wrap; margin-bottom: 12px;
  font-size: 0.82rem; font-weight: 600; color: var(--text-secondary);
}
.chart { width: 100%; height: 220px; }
.chart-grid { stroke: var(--border); stroke-width: 1; }
.chart-dot { stroke: var(--surface); stroke-width: 1.5; }
.chart-axis-label { font-size: 11px; fill: var(--text-muted); }
.chart-legend { display: flex; gap: 14px; font-weight: 500; color: var(--text-muted); }
.chart-legend--wrap { flex-wrap: wrap; margin-top: 10px; font-size: 0.79rem; }
.legend-item { display: inline-flex; align-items: center; gap: 6px; }
.legend-swatch { width: 9px; height: 9px; border-radius: 3px; background: var(--accent); }
.legend-swatch--top3 { background: var(--positive); }
.legend-swatch--page1 { background: var(--accent); }
.legend-swatch--page2 { background: var(--warning); }
.legend-swatch--beyond { background: var(--border-strong); }

.chart-figure--empty .chart-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; height: 180px; border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm); color: var(--text-muted);
  font-size: 0.85rem; text-align: center; padding: 16px;
}

.dist-bar {
  display: flex; height: 30px; border-radius: var(--radius-sm);
  overflow: hidden; background: var(--border);
}
.dist-segment { transition: filter 120ms; }
.dist-segment:hover { filter: brightness(1.08); }
.dist-segment--top3 { background: var(--positive); }
.dist-segment--page1 { background: var(--accent); }
.dist-segment--page2 { background: var(--warning); }
.dist-segment--beyond { background: var(--border-strong); }

/* --------------------------------------------------------------------- */
/* Priorities                                                             */
/* --------------------------------------------------------------------- */

.priority-list { display: flex; flex-direction: column; gap: 14px; }
.priority {
  display: grid; grid-template-columns: auto minmax(0, 1fr);
  gap: 16px; padding: 18px 20px;
  border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--surface); box-shadow: var(--shadow);
}
.priority-rank {
  display: flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border-radius: 50%;
  background: var(--accent-soft); color: var(--accent-text);
  font-weight: 680; font-size: 0.92rem; font-variant-numeric: tabular-nums;
}
.priority-title { font-size: 1rem; font-weight: 620; margin-bottom: 4px; }
.priority-summary { color: var(--text-secondary); font-size: 0.89rem; margin-bottom: 12px; }
.priority-meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }

.evidence {
  display: flex; flex-wrap: wrap; gap: 8px;
  padding: 12px; border-radius: var(--radius-sm);
  background: var(--surface-2); border: 1px solid var(--border);
}
.evidence-item { display: flex; flex-direction: column; min-width: 96px; }
.evidence-label { font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; }
.evidence-value { font-size: 0.92rem; font-weight: 620; font-variant-numeric: tabular-nums; }
.evidence-item--modeled .evidence-value::after {
  content: 'modeled'; margin-left: 6px; font-size: 0.62rem; font-weight: 600;
  text-transform: uppercase; letter-spacing: 0.05em; color: var(--warning);
  background: var(--warning-soft); padding: 1px 5px; border-radius: 4px; vertical-align: middle;
}

.rationale {
  margin-top: 12px; padding-left: 12px; border-left: 2px solid var(--border-strong);
  font-size: 0.84rem; color: var(--text-secondary);
}

/* --------------------------------------------------------------------- */
/* Badges                                                                 */
/* --------------------------------------------------------------------- */

.badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 9px; border-radius: 999px;
  font-size: 0.72rem; font-weight: 640;
  text-transform: uppercase; letter-spacing: 0.04em;
  border: 1px solid transparent; white-space: nowrap;
}
.badge--critical { color: #fff; background: var(--critical); }
.badge--high { color: #fff; background: var(--high); }
.badge--medium { color: #fff; background: var(--medium); }
.badge--low { color: var(--text-secondary); background: transparent; border-color: var(--border-strong); }
.badge--neutral { color: var(--text-secondary); background: var(--surface-2); border-color: var(--border); }
.badge--new { color: var(--accent-text); background: var(--accent-soft); }
.badge--improved { color: var(--positive); background: var(--positive-soft); }
.badge--declining { color: var(--negative); background: var(--negative-soft); }
.badge--resolved { color: var(--positive); background: var(--positive-soft); }
.badge--overdue { color: var(--negative); background: var(--negative-soft); }
.badge--unchanged { color: var(--text-muted); background: var(--surface-2); border-color: var(--border); }

.pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 11px; border-radius: 999px;
  background: var(--surface); border: 1px solid var(--border);
  font-size: 0.78rem; font-weight: 600; color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.pill strong { color: var(--text); }

/* --------------------------------------------------------------------- */
/* Tables                                                                 */
/* --------------------------------------------------------------------- */

.table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
thead th {
  position: sticky; top: 0; z-index: 1;
  padding: 9px 12px; text-align: left; white-space: nowrap;
  font-size: 0.71rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.05em;
  color: var(--text-muted); background: var(--surface-2);
  border-bottom: 1px solid var(--border);
}
tbody td { padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
tbody tr:last-child td { border-bottom: none; }
tbody tr:hover { background: var(--surface-hover); }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.mono { font-family: var(--font-mono); font-size: 0.82em; }
.truncate { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wrap { max-width: 380px; }

/* --------------------------------------------------------------------- */
/* Filter                                                                 */
/* --------------------------------------------------------------------- */

.toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.search {
  flex: 1 1 200px; min-width: 160px;
  padding: 7px 11px; font: inherit; font-size: 0.85rem;
  color: var(--text); background: var(--surface-2);
  border: 1px solid var(--border); border-radius: var(--radius-sm);
}
.search::placeholder { color: var(--text-muted); }
.chip {
  padding: 5px 11px; font: inherit; font-size: 0.78rem; font-weight: 600;
  color: var(--text-secondary); background: var(--surface-2);
  border: 1px solid var(--border); border-radius: 999px; cursor: pointer;
  transition: background 120ms, color 120ms, border-color 120ms;
}
.chip:hover { background: var(--surface-hover); color: var(--text); }
.chip[aria-pressed='true'] {
  background: var(--accent); border-color: var(--accent); color: #fff;
}

/* --------------------------------------------------------------------- */
/* Disclosure                                                             */
/* --------------------------------------------------------------------- */

details { border-top: 1px solid var(--border); }
details:first-of-type { border-top: none; }
summary {
  display: flex; align-items: center; gap: 10px;
  padding: 13px 4px; cursor: pointer; list-style: none;
  font-size: 0.89rem; font-weight: 550;
}
summary::-webkit-details-marker { display: none; }
summary::after {
  content: ''; flex: none; margin-left: auto;
  width: 7px; height: 7px; border-right: 1.5px solid var(--text-muted);
  border-bottom: 1.5px solid var(--text-muted); transform: rotate(45deg);
  transition: transform 160ms ease;
}
details[open] > summary::after { transform: rotate(-135deg); }
summary:hover { color: var(--accent-text); }
.details-body { padding: 0 4px 16px; font-size: 0.86rem; color: var(--text-secondary); }
.details-body h4 { margin: 14px 0 6px; font-size: 0.8rem; color: var(--text); }
.details-body ul { margin: 6px 0; padding-left: 20px; }
.details-body li { margin-bottom: 4px; }
.details-body code {
  font-family: var(--font-mono); font-size: 0.85em;
  background: var(--surface-2); border: 1px solid var(--border);
  padding: 1px 5px; border-radius: 4px;
}
.checklist { list-style: none; padding-left: 0; }
.checklist li { position: relative; padding-left: 22px; }
.checklist li::before {
  content: ''; position: absolute; left: 0; top: 4px;
  width: 12px; height: 12px; border: 1.5px solid var(--border-strong); border-radius: 3px;
}

.copy-block {
  position: relative; margin: 8px 0;
  padding: 10px 12px; border-radius: var(--radius-sm);
  background: var(--surface-2); border: 1px solid var(--border);
  font-family: var(--font-mono); font-size: 0.8rem;
  color: var(--text); white-space: pre-wrap; word-break: break-word;
}

/* --------------------------------------------------------------------- */
/* Empty / notice states                                                  */
/* --------------------------------------------------------------------- */

.empty {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 36px 20px; text-align: center; color: var(--text-muted);
  border: 1px dashed var(--border-strong); border-radius: var(--radius-sm);
}
.empty strong { color: var(--text-secondary); font-weight: 600; }
.empty-inline { color: var(--text-muted); font-size: 0.85rem; }

.notice {
  display: flex; gap: 10px; padding: 12px 14px;
  border-radius: var(--radius-sm); font-size: 0.85rem;
  border: 1px solid var(--border); background: var(--surface-2);
}
.notice--warn { border-color: color-mix(in srgb, var(--warning) 35%, var(--border)); background: var(--warning-soft); }
.notice-icon { flex: none; margin-top: 1px; }
.notice-title { font-weight: 620; margin-bottom: 2px; }

.footer {
  margin-top: 36px; padding-top: 20px; border-top: 1px solid var(--border);
  font-size: 0.78rem; color: var(--text-muted);
  display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap;
}

@media print {
  .topbar { position: static; backdrop-filter: none; }
  .topbar-actions, .toolbar { display: none; }
  .card, .priority { box-shadow: none; break-inside: avoid; }
  details { break-inside: avoid; }
  details:not([open]) > summary::after { display: none; }
  body { background: #fff; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`.trim();
//# sourceMappingURL=styles.js.map