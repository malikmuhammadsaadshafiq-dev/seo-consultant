/**
 * A realistic synthetic dataset.
 *
 * Deliberately *not* clean. Real Search Console data has long-tail noise,
 * queries that rank on several URLs, pages GA4 knows about that GSC does not,
 * and a handful of genuine technical faults. A fixture without those does not
 * exercise the code that matters, and every detector here exists because real
 * sites hit these cases.
 *
 * The site is a fictional running-shoe retailer. No real customer data appears
 * anywhere in this repository.
 */
import type { AnalyticsDataset, CapabilityReport, ComparisonWindow, CrawlDataset, SearchDataset, SeoDataset } from '../core/types.js';
export declare const FIXTURE_WINDOW: ComparisonWindow;
export declare function buildSearchFixture(scale?: number, range?: import("../core/types.js").DateRange): SearchDataset;
export declare function buildAnalyticsFixture(scale?: number, range?: import("../core/types.js").DateRange): AnalyticsDataset;
/**
 * The crawl fixture.
 *
 * Contains one instance of each fault class the auditor detects, placed on
 * pages whose traffic makes the severity escalation observable.
 */
export declare function buildCrawlFixture(): CrawlDataset;
export declare function buildCapabilities(overrides?: Partial<Record<string, boolean>>): CapabilityReport;
export interface FixtureOptions {
    readonly withAnalytics?: boolean;
    readonly withCrawl?: boolean;
    readonly withPrevious?: boolean;
    /** Scale applied to the previous period, to simulate week-over-week change. */
    readonly previousScale?: number;
}
export declare function buildFixtureDataset(options?: FixtureOptions): SeoDataset;
export declare const FIXTURE_ORIGIN = "https://stridelabs.example";
//# sourceMappingURL=fixture.d.ts.map