/**
 * Google Analytics 4 provider (Data API).
 *
 * Answers: "What happens after users arrive on the site?"
 *
 * Two distinctions matter here and are easy to get wrong:
 *
 * 1. The **Data API** (`runReport`) is the reporting surface. The **Admin API**
 *    (`listAccounts` / `listProperties`) is only for discovery during
 *    onboarding. They are different APIs; this module keeps them separate.
 *
 * 2. GA4 renamed `conversions` to `keyEvents` in 2024, and properties on
 *    either side of that migration reject the other name outright. Rather than
 *    guess, `runReport` degrades metric-by-metric: it retries without the
 *    metrics the property rejected, so a property that lacks revenue still
 *    returns sessions and engagement instead of failing the whole report.
 */
import type { AnalyticsDataset, DateRange } from '../core/types.js';
import { type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';
/** Metric names, newest first. The first that the property accepts is used. */
declare const METRIC_ALIASES: Record<string, readonly string[]>;
export interface ReportRow {
    readonly dimensions: readonly string[];
    readonly metrics: Readonly<Record<string, number>>;
}
export interface ReportResult {
    readonly rows: readonly ReportRow[];
    readonly totals: Readonly<Record<string, number>>;
    /** Metrics the property rejected, so callers can report honest gaps. */
    readonly unavailableMetrics: readonly string[];
    readonly currency: string;
}
/**
 * Convert a GA4 `runReport` response into rows keyed by metric name.
 *
 * GA4 returns parallel header/value arrays; zipping them here means no
 * downstream code has to care about column ordering.
 */
export declare function normalizeRunReport(raw: unknown): ReportResult;
/**
 * Flatten GA4's property discovery response.
 *
 * `accountSummaries.list` is the only Admin API call that enumerates
 * properties, and it nests them one level down:
 *
 *   { accountSummaries: [ { name: "accountSummaries/1",
 *                           propertySummaries: [ { property: "properties/2" } ] } ] }
 *
 * Reading the outer array directly yields account records whose `name` is
 * `accountSummaries/1`, which would surface as a bogus property id. When a
 * response carries `propertySummaries`, those are the properties; otherwise the
 * payload is already a flat list and is passed through unchanged.
 */
export declare function flattenPropertySummaries(raw: unknown): unknown[];
/** Read a metric by logical name, trying each alias the property might use. */
export declare function readMetric(metrics: Readonly<Record<string, number>>, logicalName: keyof typeof METRIC_ALIASES): number;
export declare function buildAnalyticsDataset(input: {
    range: DateRange;
    landingPages: ReportResult;
    channels: ReportResult;
    collectedAt: string;
    conversionEvents?: readonly string[];
}): AnalyticsDataset;
export interface AnalyticsProviderOptions {
    readonly client: ComposioClient;
    readonly resolver: ToolResolver;
}
export interface RunReportRequest {
    readonly propertyId: string;
    readonly range: DateRange;
    readonly dimensions: readonly string[];
    readonly metrics: readonly (keyof typeof METRIC_ALIASES)[];
    readonly limit?: number;
    /** Restrict to organic search sessions. */
    readonly organicOnly?: boolean;
    readonly orderByMetric?: string;
}
export declare class AnalyticsProvider {
    private readonly client;
    private readonly resolver;
    constructor(options: AnalyticsProviderOptions);
    /** GA4 properties visible to the account. Admin API - discovery only. */
    listProperties(): Promise<{
        propertyId: string;
        displayName?: string;
    }[]>;
    /**
     * Run a GA4 Data API report, degrading gracefully on rejected metrics.
     *
     * If the property rejects `keyEvents` (or `totalRevenue`, on a non-ecommerce
     * property), the metric is dropped and the report is retried rather than
     * failing. The dropped names are returned so callers can say "revenue is not
     * available on this property" instead of quietly reporting zero.
     */
    runReport(request: RunReportRequest): Promise<ReportResult>;
}
export declare const GA4_DIMENSIONS: {
    readonly landingPage: "landingPagePlusQueryString";
    readonly channel: "sessionDefaultChannelGroup";
};
export {};
//# sourceMappingURL=analytics.d.ts.map