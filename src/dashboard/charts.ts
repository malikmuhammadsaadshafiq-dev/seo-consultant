/**
 * Inline SVG chart primitives.
 *
 * The dashboard must be a single self-contained file that opens from disk with
 * no network access, so a charting library is not an option. These functions
 * emit plain SVG with no external dependencies and no runtime.
 *
 * Every chart is built to be readable rather than decorative:
 *   - colours come from CSS custom properties, so charts follow the theme
 *     (including dark mode) without any JavaScript
 *   - each chart carries `role="img"` and a `<title>`, so it is announced
 *     properly by screen readers instead of being silently skipped
 *   - nothing relies on colour alone to convey meaning
 */

import { formatCompact, round } from '../core/util.js';

export interface Point {
  readonly label: string;
  readonly value: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Deterministic id suffix so multiple charts on a page cannot collide. */
let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

/** Reset ids so generated output is byte-stable across runs (used in tests). */
export function resetChartIds(): void {
  idCounter = 0;
}

// ---------------------------------------------------------------------------
// Health gauge
// ---------------------------------------------------------------------------

/**
 * A 240-degree arc gauge for the health score.
 *
 * The arc is drawn as a single stroked path with `stroke-dasharray` set to the
 * fraction filled, which is far cheaper than computing arc endpoints and is
 * exact for any score.
 */
export function renderGauge(score: number, grade: string, delta: number | null): string {
  const size = 200;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const cx = size / 2;
  const cy = size / 2;

  // 240deg sweep starting from 150deg (bottom-left) to 30deg (bottom-right).
  const startAngle = 150;
  const sweep = 240;
  const circumference = 2 * Math.PI * radius;
  const arcLength = (sweep / 360) * circumference;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * arcLength;

  const toXY = (angle: number): { x: number; y: number } => {
    const radians = (angle * Math.PI) / 180;
    return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
  };
  const start = toXY(startAngle);
  const end = toXY(startAngle + sweep);
  const arcPath = `M ${round(start.x, 2)} ${round(start.y, 2)} A ${radius} ${radius} 0 1 1 ${round(end.x, 2)} ${round(end.y, 2)}`;

  const tone = score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : 'poor';
  const deltaMarkup =
    delta === null
      ? '<tspan class="gauge-delta gauge-delta--flat">first measurement</tspan>'
      : `<tspan class="gauge-delta gauge-delta--${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(round(delta, 1))} vs last run</tspan>`;

  return `
<svg class="gauge" viewBox="0 0 ${size} ${size}" role="img" aria-labelledby="${nextId('gauge-title')}">
  <title>SEO health score: ${round(score, 0)} out of 100 (${escapeXml(grade)})</title>
  <path d="${arcPath}" class="gauge-track" fill="none" stroke-width="${strokeWidth}" stroke-linecap="round" />
  <path d="${arcPath}" class="gauge-fill gauge-fill--${tone}" fill="none" stroke-width="${strokeWidth}"
        stroke-linecap="round" stroke-dasharray="${round(filled, 2)} ${round(circumference, 2)}" />
  <text x="${cx}" y="${cy - 4}" class="gauge-score" text-anchor="middle">${round(score, 0)}</text>
  <text x="${cx}" y="${cy + 22}" class="gauge-grade" text-anchor="middle">${escapeXml(grade.toUpperCase())}</text>
  <text x="${cx}" y="${cy + 46}" class="gauge-meta" text-anchor="middle">${deltaMarkup}</text>
</svg>`.trim();
}

// ---------------------------------------------------------------------------
// Trend line
// ---------------------------------------------------------------------------

export interface TrendSeries {
  readonly name: string;
  readonly points: readonly Point[];
  /** CSS custom property name supplying the stroke colour. */
  readonly colorVar: string;
}

/**
 * Multi-series line chart with a soft area fill under the primary series.
 *
 * Each series is scaled to its own maximum. Clicks and impressions differ by
 * an order of magnitude, so a shared axis would flatten clicks into the
 * baseline and hide exactly the movement the chart exists to show. The y-axis
 * is therefore deliberately unlabelled - this chart is about shape, and the
 * exact values live in the table beside it.
 */
export function renderTrendChart(series: readonly TrendSeries[], title: string): string {
  const width = 720;
  const height = 220;
  const padding = { top: 16, right: 16, bottom: 28, left: 16 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const pointCount = Math.max(...series.map((item) => item.points.length), 0);
  if (pointCount < 2) {
    return renderEmptyChart(title, 'At least two runs are needed before trends can be drawn.');
  }

  const gradientId = nextId('trend-gradient');
  const layers: string[] = [];

  // Horizontal guide lines give the eye a baseline without axis clutter.
  for (let i = 0; i <= 3; i += 1) {
    const y = padding.top + (plotHeight / 3) * i;
    layers.push(
      `<line class="chart-grid" x1="${padding.left}" y1="${round(y, 1)}" x2="${width - padding.right}" y2="${round(y, 1)}" />`,
    );
  }

  series.forEach((item, index) => {
    const max = Math.max(...item.points.map((point) => point.value), 1);
    const step = item.points.length > 1 ? plotWidth / (item.points.length - 1) : 0;

    const coordinates = item.points.map((point, pointIndex) => ({
      x: padding.left + step * pointIndex,
      y: padding.top + plotHeight - (point.value / max) * plotHeight,
      point,
    }));

    const linePath = coordinates
      .map(
        (coord, coordIndex) =>
          `${coordIndex === 0 ? 'M' : 'L'} ${round(coord.x, 1)} ${round(coord.y, 1)}`,
      )
      .join(' ');

    if (index === 0) {
      const areaPath = `${linePath} L ${round(padding.left + plotWidth, 1)} ${padding.top + plotHeight} L ${padding.left} ${padding.top + plotHeight} Z`;
      layers.push(`<path d="${areaPath}" fill="url(#${gradientId})" />`);
    }

    layers.push(
      `<path d="${linePath}" fill="none" class="chart-line" style="stroke: var(${item.colorVar})" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`,
    );

    for (const coord of coordinates) {
      layers.push(
        `<circle cx="${round(coord.x, 1)}" cy="${round(coord.y, 1)}" r="3.5" class="chart-dot" style="fill: var(${item.colorVar})"><title>${escapeXml(item.name)} — ${escapeXml(coord.point.label)}: ${formatCompact(coord.point.value)}</title></circle>`,
      );
    }
  });

  // Label the first, middle and last x positions only, to avoid crowding.
  const primary = series[0];
  const labels: string[] = [];
  if (primary) {
    const step = primary.points.length > 1 ? plotWidth / (primary.points.length - 1) : 0;
    const indices = [0, Math.floor((primary.points.length - 1) / 2), primary.points.length - 1];
    for (const index of [...new Set(indices)]) {
      const point = primary.points[index];
      if (!point) continue;
      const anchor = index === 0 ? 'start' : index === primary.points.length - 1 ? 'end' : 'middle';
      labels.push(
        `<text x="${round(padding.left + step * index, 1)}" y="${height - 8}" class="chart-axis-label" text-anchor="${anchor}">${escapeXml(point.label)}</text>`,
      );
    }
  }

  const legend = series
    .map(
      (item) =>
        `<span class="legend-item"><span class="legend-swatch" style="background: var(${item.colorVar})"></span>${escapeXml(item.name)}</span>`,
    )
    .join('');

  return `
<figure class="chart-figure">
  <figcaption class="chart-caption">
    <span>${escapeXml(title)}</span>
    <span class="chart-legend">${legend}</span>
  </figcaption>
  <svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img">
    <title>${escapeXml(title)}</title>
    <defs>
      <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.18" />
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
      </linearGradient>
    </defs>
    ${layers.join('\n    ')}
    ${labels.join('\n    ')}
  </svg>
</figure>`.trim();
}

// ---------------------------------------------------------------------------
// Sparkline
// ---------------------------------------------------------------------------

/** A compact inline trend indicator for KPI cards. */
export function renderSparkline(values: readonly number[], improving: boolean): string {
  if (values.length < 2) return '';
  const width = 88;
  const height = 28;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const step = width / (values.length - 1);

  const path = values
    .map((value, index) => {
      const x = step * index;
      const y = height - ((value - min) / range) * (height - 4) - 2;
      return `${index === 0 ? 'M' : 'L'} ${round(x, 1)} ${round(y, 1)}`;
    })
    .join(' ');

  return `<svg class="sparkline sparkline--${improving ? 'up' : 'down'}" viewBox="0 0 ${width} ${height}" role="img" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`;
}

// ---------------------------------------------------------------------------
// Position distribution
// ---------------------------------------------------------------------------

/**
 * Stacked bar showing where impressions actually rank.
 *
 * More honest than an average position figure, which one long tail of
 * position-90 queries can distort beyond usefulness.
 */
export function renderDistributionBar(
  buckets: readonly { label: string; value: number; tone: string }[],
): string {
  const total = buckets.reduce((acc, bucket) => acc + bucket.value, 0);
  if (total === 0) {
    return '<p class="empty-inline">No impressions recorded in this period.</p>';
  }

  const segments = buckets
    .filter((bucket) => bucket.value > 0)
    .map((bucket) => {
      const percent = (bucket.value / total) * 100;
      return `<div class="dist-segment dist-segment--${bucket.tone}" style="width: ${round(percent, 2)}%" title="${escapeXml(bucket.label)}: ${formatCompact(bucket.value)} impressions (${round(percent, 1)}%)"><span class="visually-hidden">${escapeXml(bucket.label)}: ${round(percent, 1)}%</span></div>`;
    })
    .join('');

  const legend = buckets
    .map(
      (bucket) =>
        `<span class="legend-item"><span class="legend-swatch legend-swatch--${bucket.tone}"></span>${escapeXml(bucket.label)} <strong>${round((bucket.value / total) * 100, 0)}%</strong></span>`,
    )
    .join('');

  return `<div class="dist"><div class="dist-bar" role="img" aria-label="Impression distribution by ranking position">${segments}</div><div class="chart-legend chart-legend--wrap">${legend}</div></div>`;
}

// ---------------------------------------------------------------------------
// Category score bars
// ---------------------------------------------------------------------------

export function renderScoreBar(score: number, measured: boolean): string {
  if (!measured) {
    return '<div class="score-bar score-bar--unmeasured"><span class="visually-hidden">Not measured</span></div>';
  }
  const tone = score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : 'poor';
  return `<div class="score-bar" role="img" aria-label="Score ${round(score, 0)} out of 100"><div class="score-bar-fill score-bar-fill--${tone}" style="width: ${round(Math.max(0, Math.min(100, score)), 1)}%"></div></div>`;
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

export function renderEmptyChart(title: string, message: string): string {
  return `
<figure class="chart-figure chart-figure--empty">
  <figcaption class="chart-caption"><span>${escapeXml(title)}</span></figcaption>
  <div class="chart-empty">
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
      <path d="M3 3v18h18" stroke-linecap="round" />
      <path d="M7 15l4-4 3 3 5-6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 3" />
    </svg>
    <p>${escapeXml(message)}</p>
  </div>
</figure>`.trim();
}

export { escapeXml };
