/**
 * Website crawling.
 *
 * Search Console and GA4 cannot see titles, canonicals, headings or internal
 * links, so a crawl is required for technical and internal-link analysis.
 *
 * This ships a built-in crawler rather than making a paid provider mandatory:
 * technical SEO is core to the product, and requiring a Firecrawl key before
 * the plugin can find a canonical bug would be a bad trade. A Firecrawl
 * adapter is provided for sites that need JavaScript rendering, which the
 * built-in crawler deliberately does not do.
 *
 * Crawling etiquette is not optional. The built-in crawler:
 *   - fetches and honours robots.txt, including Disallow and Crawl-delay
 *   - identifies itself honestly in the User-Agent
 *   - limits concurrency and paces requests
 *   - obeys a hard page cap so it can never run away on a large site
 */
import type { CrawlDataset, CrawledPage, OutboundLink } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import type { FetchLike } from './composio.js';
export interface CrawlOptions {
    readonly origin: string;
    /** Additional entry points, typically the top pages from Search Console. */
    readonly seedPaths?: readonly string[];
    readonly maxPages?: number;
    readonly concurrency?: number;
    /** Minimum gap between requests, raised automatically by robots Crawl-delay. */
    readonly delayMs?: number;
    readonly timeoutMs?: number;
    readonly respectRobots?: boolean;
    readonly logger: Logger;
    readonly fetch?: FetchLike;
}
export interface RobotsRules {
    readonly disallow: readonly string[];
    readonly allow: readonly string[];
    readonly crawlDelayMs: number;
    readonly sitemaps: readonly string[];
}
/**
 * Parse robots.txt, honouring the record that applies to us.
 *
 * A `User-agent: *` group applies unless a group names our bot specifically,
 * in which case the specific group wins - which is what the standard requires.
 */
export declare function parseRobots(text: string, userAgent?: string): RobotsRules;
export declare function isAllowedByRobots(path: string, rules: RobotsRules): boolean;
export interface ParsedHtml {
    readonly title?: string;
    readonly metaDescription?: string;
    readonly canonical?: string;
    readonly robotsMeta?: string;
    readonly h1: string[];
    readonly h2: string[];
    readonly wordCount: number;
    readonly links: OutboundLink[];
}
/**
 * Extract the SEO-relevant surface of an HTML document.
 *
 * Regex parsing is a deliberate trade: a full DOM parser would add a heavy
 * dependency for a fixed, well-defined extraction set. Every pattern here is
 * anchored and the input is pre-stripped of scripts, styles and comments.
 */
export declare function parseHtml(html: string, baseUrl: string): ParsedHtml;
export declare class SiteCrawler {
    private readonly options;
    private readonly fetchImpl;
    private robots;
    constructor(options: CrawlOptions);
    crawl(): Promise<CrawlDataset>;
    private loadRobots;
    /**
     * Fetch one page, recording the redirect chain hop by hop.
     *
     * Redirects are followed manually (`redirect: 'manual'`) because the chain
     * itself is a finding: a 4-hop chain to a high-traffic page is a real,
     * reportable problem that `redirect: 'follow'` would hide entirely.
     */
    private fetchPage;
    private request;
}
/**
 * Normalize a Firecrawl scrape response into a `CrawledPage`.
 *
 * Kept as a pure function so the adapter is testable without a Firecrawl key,
 * and so the same normalization serves MCP-mode ingestion.
 */
export declare function normalizeFirecrawlPage(raw: unknown, collectedAt: string): CrawledPage | null;
//# sourceMappingURL=crawler.d.ts.map