/**
 * The joined view: search + traffic + conversions + crawl, per page and per query.
 *
 * This is the module that makes the whole product more than a Search Console
 * re-skin. On its own, GSC says "this keyword ranks 12th". GA4 says "this page
 * converts at 4%". Joined, they say "this keyword ranks 12th on a page that
 * converts at 4% and earns $18 per organic session, so moving it to page one
 * is worth roughly $2,400/month" - which is a business case, not a metric.
 *
 * The join key is the canonical path produced by `core/urls.ts`. Everything
 * upstream normalizes to it, so the join here is a straight map lookup rather
 * than fuzzy matching.
 */
import type { PagePerformanceRecord, QueryPageRecord, SearchIntent, SeoDataset } from '../core/types.js';
import { type PageRole } from '../core/urls.js';
/**
 * Classify search intent from the query text.
 *
 * This is a heuristic and is labelled `inferred` wherever it surfaces. Ordering
 * matters: "best running shoes price" is transactional, not commercial, so
 * transactional markers are tested first.
 */
export declare function classifyIntent(query: string): SearchIntent;
/** How much commercial weight an intent carries in prioritization (0-1). */
export declare function intentWeight(intent: SearchIntent): number;
export interface PageInsight {
    readonly path: string;
    readonly clicks: number;
    readonly impressions: number;
    readonly ctr: number;
    readonly position: number;
    readonly sessions?: number;
    readonly engagementRate?: number;
    readonly conversions?: number;
    readonly revenue?: number;
    /** Revenue per organic session. The key input to value-weighted priority. */
    readonly revenuePerSession?: number;
    /** Conversions per organic session. */
    readonly conversionRate?: number;
    readonly title?: string;
    readonly metaDescription?: string;
    readonly h1?: string;
    readonly wordCount?: number;
    readonly canonical?: string;
    readonly statusCode?: number;
    readonly internalLinksIn: number;
    readonly internalLinksOut: number;
    readonly role: PageRole;
    readonly topQueries: readonly QueryPageRecord[];
    readonly performance?: PagePerformanceRecord;
}
export interface QueryInsight {
    readonly query: string;
    readonly clicks: number;
    readonly impressions: number;
    readonly ctr: number;
    readonly position: number;
    readonly intent: SearchIntent;
    /** The page ranking best for this query, by clicks then impressions. */
    readonly bestPage?: string;
    /** Every page that ranks for this query - the cannibalization signal. */
    readonly pages: readonly QueryPageRecord[];
}
/**
 * A single pre-computed view of the dataset.
 *
 * Built once per run and handed to every intelligence module, so that eight
 * skills cannot disagree about what a page's conversion rate is.
 */
export interface InsightIndex {
    readonly pages: readonly PageInsight[];
    readonly queries: readonly QueryInsight[];
    readonly pagesByPath: ReadonlyMap<string, PageInsight>;
    readonly queriesByText: ReadonlyMap<string, QueryInsight>;
    /** Site-wide revenue per organic session, used when a page has no own data. */
    readonly siteRevenuePerSession: number;
    readonly siteConversionRate: number;
    readonly currency: string;
    readonly hasAnalytics: boolean;
    readonly hasCrawl: boolean;
    readonly hasRevenue: boolean;
}
export declare function buildInsightIndex(dataset: SeoDataset): InsightIndex;
export declare function expectedCtr(position: number): number;
/**
 * Modeled additional monthly clicks from moving a query to `targetPosition`.
 *
 * Uses the query's own impressions, so it is grounded in observed demand
 * rather than third-party volume estimates. Weekly impressions are scaled to a
 * month by 30/`periodDays`.
 */
export declare function estimateClickGain(input: {
    impressions: number;
    currentPosition: number;
    targetPosition: number;
    currentClicks: number;
    periodDays: number;
}): number;
/** Modeled monthly revenue from a click gain, using page-then-site economics. */
export declare function estimateRevenueGain(clickGain: number, page: PageInsight | undefined, index: InsightIndex): number | undefined;
/** Aggregate weighted position across a set of records. */
export declare function aggregatePosition(records: readonly {
    position: number;
    impressions: number;
}[]): number;
export declare function totalImpressions(records: readonly {
    impressions: number;
}[]): number;
export declare function totalClicks(records: readonly {
    clicks: number;
}[]): number;
//# sourceMappingURL=insights.d.ts.map