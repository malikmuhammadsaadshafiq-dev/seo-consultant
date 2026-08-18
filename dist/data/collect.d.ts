/**
 * Dataset assembly.
 *
 * Fans out to every available provider, normalizes the results, and returns
 * one `SeoDataset`. This is the only place that knows how many providers
 * exist; everything above it sees a single object.
 *
 * Two collection modes are supported deliberately:
 *
 *   API mode - this module drives Composio over HTTP with an API key. Required
 *              for the unattended Monday routine, which has no conversation to
 *              call MCP tools from.
 *   MCP mode - Claude calls Composio's MCP tools during a conversation and
 *              writes the raw responses to disk; `ingestRawFiles` folds them
 *              into exactly the same dataset. No API key needed.
 *
 * Both paths share the provider normalizers, so the two modes cannot drift.
 *
 * Optional providers fail soft: a crawl that times out costs the technical
 * audit and nothing else. A required provider failing aborts the run with an
 * actionable error, because there is no meaningful SEO analysis without it.
 */
import type { CapabilityReport, ComparisonWindow, SeoDataset, Site } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import { type AnalyticsProvider } from '../integrations/analytics.js';
import type { PerformanceProvider } from '../integrations/performance.js';
import { type SearchConsoleProvider } from '../integrations/search-console.js';
import type { BacklinkProvider } from '../integrations/backlinks.js';
export interface CollectOptions {
    readonly site: Site;
    readonly window: ComparisonWindow;
    readonly capabilities: CapabilityReport;
    readonly logger: Logger;
    readonly searchConsole?: SearchConsoleProvider;
    readonly analytics?: AnalyticsProvider;
    readonly backlinks?: BacklinkProvider;
    readonly performance?: PerformanceProvider;
    /** Crawl budget. Higher is more thorough and slower. */
    readonly maxCrawlPages?: number;
    /** Skip the crawl entirely (used by `--fast` weekly runs). */
    readonly skipCrawl?: boolean;
    /** Number of top pages to test with PageSpeed Insights. 0 disables. */
    readonly performanceSampleSize?: number;
}
/**
 * Collect everything available for one site and one window.
 *
 * Search Console is fetched first and awaited, because the crawl seeds itself
 * from the top-performing pages - crawling the pages that actually earn
 * traffic matters far more than crawling the first N links found.
 */
export declare function collectDataset(options: CollectOptions): Promise<SeoDataset>;
export type RawSourceKind = 'gsc-queries' | 'gsc-pages' | 'gsc-query-pages' | 'gsc-devices' | 'ga4-landing-pages' | 'ga4-channels';
export interface RawIngestFile {
    readonly kind: RawSourceKind;
    readonly path: string;
    /** Which half of the comparison this file covers. */
    readonly period: 'current' | 'previous';
}
/**
 * Build a dataset from raw provider JSON captured by Claude via MCP tools.
 *
 * This is what lets the plugin work with zero API keys: Claude executes the
 * Composio MCP tool in-conversation, writes the response to disk, and the CLI
 * normalizes it through the exact same code path that API mode uses.
 */
export declare function ingestRawFiles(input: {
    site: Site;
    window: ComparisonWindow;
    capabilities: CapabilityReport;
    files: readonly RawIngestFile[];
    logger: Logger;
}): Promise<SeoDataset>;
/** Normalize a path list for crawl seeding. Exported for tests. */
export declare function normalizeSeedPaths(paths: readonly string[]): string[];
//# sourceMappingURL=collect.d.ts.map