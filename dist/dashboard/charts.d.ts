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
export interface Point {
    readonly label: string;
    readonly value: number;
}
declare function escapeXml(value: string): string;
/** Reset ids so generated output is byte-stable across runs (used in tests). */
export declare function resetChartIds(): void;
/**
 * A 240-degree arc gauge for the health score.
 *
 * The arc is drawn as a single stroked path with `stroke-dasharray` set to the
 * fraction filled, which is far cheaper than computing arc endpoints and is
 * exact for any score.
 */
export declare function renderGauge(score: number, grade: string, delta: number | null): string;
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
export declare function renderTrendChart(series: readonly TrendSeries[], title: string): string;
/** A compact inline trend indicator for KPI cards. */
export declare function renderSparkline(values: readonly number[], improving: boolean): string;
/**
 * Stacked bar showing where impressions actually rank.
 *
 * More honest than an average position figure, which one long tail of
 * position-90 queries can distort beyond usefulness.
 */
export declare function renderDistributionBar(buckets: readonly {
    label: string;
    value: number;
    tone: string;
}[]): string;
export declare function renderScoreBar(score: number, measured: boolean): string;
export declare function renderEmptyChart(title: string, message: string): string;
export { escapeXml };
//# sourceMappingURL=charts.d.ts.map