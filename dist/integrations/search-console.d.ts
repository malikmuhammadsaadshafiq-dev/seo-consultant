/**
 * Google Search Console provider.
 *
 * Answers: "How are people discovering this site through Google Search?"
 *
 * The normalizers are exported separately from the fetching code on purpose.
 * This plugin supports two collection modes:
 *
 *   - API mode  - this module calls Composio directly (used by scheduled runs).
 *   - MCP mode  - Claude calls Composio's MCP tools in-conversation and pipes
 *                 the raw JSON to `seo-consultant ingest`.
 *
 * Both paths call the same `normalizeSearchAnalytics()`, so the two modes can
 * never disagree about what a number means.
 */
import type { DateRange, DimensionSlice, PageRecord, QueryPageRecord, QueryRecord, SearchDataset, SearchMetrics } from '../core/types.js';
import { type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';
export type GscDimension = 'query' | 'page' | 'date' | 'country' | 'device' | 'searchAppearance';
export interface SearchAnalyticsRequest {
    readonly siteUrl: string;
    readonly range: DateRange;
    readonly dimensions: readonly GscDimension[];
    readonly rowLimit?: number;
    readonly type?: 'web' | 'image' | 'video' | 'news' | 'discover' | 'googleNews';
}
/** One row of the GSC search analytics response, already keyed by dimension. */
export interface SearchAnalyticsRow extends SearchMetrics {
    readonly keys: readonly string[];
}
/**
 * Turn any reasonable shape of a searchAnalytics response into typed rows.
 *
 * Tolerates the raw Google envelope (`{rows:[...]}`), a Composio-wrapped
 * envelope (`{data:{rows:[...]}}`), or a bare array, because the exact
 * wrapping differs between the REST API, the MCP tool, and provider versions.
 */
export declare function normalizeSearchAnalytics(raw: unknown): SearchAnalyticsRow[];
/** Aggregate rows into the site-level totals. Position is impression-weighted. */
export declare function aggregateMetrics(rows: readonly SearchMetrics[]): SearchMetrics;
export declare function toQueryRecords(rows: readonly SearchAnalyticsRow[], collectedAt: string): QueryRecord[];
export declare function toPageRecords(rows: readonly SearchAnalyticsRow[], collectedAt: string): PageRecord[];
export declare function toQueryPageRecords(rows: readonly SearchAnalyticsRow[], collectedAt: string): QueryPageRecord[];
export declare function toDimensionSlices(rows: readonly SearchAnalyticsRow[]): DimensionSlice[];
/**
 * Assemble a full `SearchDataset` from the four dimension slices.
 *
 * Totals are computed from the *page* slice rather than the query slice:
 * Google withholds long-tail/anonymized queries, so summing queries
 * understates real traffic, sometimes by 30%+.
 */
export declare function buildSearchDataset(input: {
    range: DateRange;
    queries: readonly SearchAnalyticsRow[];
    pages: readonly SearchAnalyticsRow[];
    queryPages: readonly SearchAnalyticsRow[];
    devices?: readonly SearchAnalyticsRow[];
    countries?: readonly SearchAnalyticsRow[];
    collectedAt: string;
}): SearchDataset;
export interface SearchConsoleProviderOptions {
    readonly client: ComposioClient;
    readonly resolver: ToolResolver;
}
export declare class SearchConsoleProvider {
    private readonly client;
    private readonly resolver;
    constructor(options: SearchConsoleProviderOptions);
    /** Properties the authorized account can read. */
    listSites(): Promise<{
        siteUrl: string;
        permissionLevel?: string;
    }[]>;
    /**
     * Query search analytics, following pagination until exhausted.
     *
     * `dataState: 'final'` is deliberate - the default includes fresh, unstable
     * rows that would make week-over-week comparisons jitter.
     */
    searchAnalytics(request: SearchAnalyticsRequest): Promise<SearchAnalyticsRow[]>;
    /** Indexing status for a single URL. Returns null when unsupported. */
    inspectUrl(siteUrl: string, url: string): Promise<Record<string, unknown> | null>;
}
//# sourceMappingURL=search-console.d.ts.map