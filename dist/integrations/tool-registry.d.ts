/**
 * Logical operation -> Composio tool slug resolution.
 *
 * The problem this solves: Composio's tool catalog is versioned independently
 * of this plugin. A slug hardcoded today can be renamed tomorrow, and the
 * failure surfaces as an opaque 404 inside an unattended Monday-morning run.
 *
 * The strategy:
 *   1. Try known-good candidate slugs in order (zero network cost when a hit).
 *   2. On miss, fetch the live toolkit catalog and score every tool against the
 *      operation's keywords, picking the best match above a threshold.
 *   3. Persist the resolution so discovery is paid once, not per run.
 *
 * `seo-consultant doctor --refresh-tools` clears the cache and re-discovers,
 * which is the documented fix whenever a provider call starts 404ing.
 *
 * The first candidate for each Google operation was verified against a live
 * Composio account on 2026-08-18, so the common path resolves without a
 * catalog lookup. The remaining candidates are kept as fallbacks in case
 * Composio reverts to an older naming scheme.
 */
import type { Logger } from '../core/logger.js';
import type { ComposioClient, ComposioToolDescriptor } from './composio.js';
/** Every provider capability this plugin needs, named independently of vendors. */
export type Operation = 'gsc.listSites' | 'gsc.searchAnalytics' | 'gsc.inspectUrl' | 'gsc.listSitemaps' | 'ga4.runReport' | 'ga4.listAccounts' | 'ga4.listProperties' | 'crawl.scrape' | 'crawl.map' | 'backlinks.list' | 'backlinks.referringDomains';
export interface OperationSpec {
    readonly operation: Operation;
    readonly toolkit: string;
    /** Tried in order before any network discovery happens. */
    readonly candidates: readonly string[];
    /** Tokens that must appear in a discovered slug for it to be considered. */
    readonly required: readonly string[];
    /**
     * Treat `required` as "any of" rather than "all of". Needed where one
     * provider tool serves an operation named after a different noun — GA4's
     * account-summaries call is how you enumerate properties.
     */
    readonly matchAnyRequired?: boolean;
    /** Tokens that raise a candidate's score. */
    readonly preferred: readonly string[];
    /** Tokens that disqualify a candidate outright. */
    readonly excluded: readonly string[];
    readonly description: string;
}
/**
 * Toolkit slugs as published by Composio.
 *
 * These are the underscored forms, verified against a live account: the
 * connection manager reports `toolkit: "google_search_console"`, and Composio's
 * own catalog page is published at /toolkits/google_search_console. The
 * concatenated spellings (`googlesearchconsole`) match no toolkit and silently
 * degrade both catalog discovery and the connection check, which reports a
 * connected provider as unavailable.
 */
export declare const TOOLKITS: {
    readonly searchConsole: "google_search_console";
    readonly analytics: "google_analytics";
    readonly firecrawl: "firecrawl";
    readonly ahrefs: "ahrefs";
};
export declare const OPERATIONS: Record<Operation, OperationSpec>;
/** Persisted between runs so discovery happens at most once per operation. */
export interface ToolResolutionCache {
    readonly resolved: Record<string, string>;
    readonly resolvedAt: Record<string, string>;
}
export declare function emptyResolutionCache(): ToolResolutionCache;
export interface ToolResolverOptions {
    readonly client: ComposioClient;
    readonly logger: Logger;
    readonly cache: ToolResolutionCache;
    /** Called whenever a new resolution is learned, so it can be persisted. */
    readonly onResolve?: (operation: Operation, slug: string) => void;
}
export declare class ToolResolver {
    private readonly client;
    private readonly logger;
    private readonly resolved;
    private readonly onResolve?;
    constructor(options: ToolResolverOptions);
    /** Forget every cached resolution, forcing rediscovery. */
    clear(): void;
    snapshot(): ToolResolutionCache;
    resolve(operation: Operation): Promise<string>;
    /**
     * Catalog lookups are advisory: if the catalog endpoint is unavailable we
     * still want to try the candidate slugs rather than fail the whole run.
     */
    private safeListTools;
    private remember;
}
/**
 * Score every catalog tool against the operation and return the best match.
 *
 * Exported for testing: this is the logic that keeps the plugin working
 * through a provider rename, so it needs direct coverage.
 */
export declare function discoverBestMatch(spec: OperationSpec, catalog: readonly ComposioToolDescriptor[]): string | null;
//# sourceMappingURL=tool-registry.d.ts.map