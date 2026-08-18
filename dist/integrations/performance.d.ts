/**
 * Page performance provider (optional capability).
 *
 * Uses Google's PageSpeed Insights API, which returns both lab (Lighthouse)
 * and field (Chrome UX Report) data. Field data is preferred wherever it
 * exists: Core Web Vitals as Google actually assesses them come from real user
 * measurements, not a synthetic lab run, and the two routinely disagree.
 *
 * PSI works without an API key at low volume. A key raises the quota and is
 * read from configuration when present. Because only a handful of the highest
 * traffic URLs are ever tested, the unkeyed quota is usually sufficient.
 */
import type { PagePerformanceRecord, PerformanceDataset } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import type { FetchLike } from './composio.js';
export interface PerformanceProviderOptions {
    readonly apiKey?: string;
    readonly logger: Logger;
    readonly fetch?: FetchLike;
    readonly timeoutMs?: number;
}
/** Parse a PSI v5 response into a normalized record. */
export declare function normalizePageSpeed(raw: unknown, options: {
    url: string;
    strategy: 'mobile' | 'desktop';
    collectedAt: string;
}): PagePerformanceRecord | null;
export declare class PerformanceProvider {
    private readonly apiKey?;
    private readonly logger;
    private readonly fetchImpl;
    private readonly timeoutMs;
    constructor(options: PerformanceProviderOptions);
    /**
     * Test a small set of URLs.
     *
     * Requests are issued sequentially with a pause between them: PSI is slow
     * (10-30s per URL) and aggressively rate-limits parallel callers. Individual
     * failures are logged and skipped so one bad URL cannot fail the audit.
     */
    measure(urls: readonly string[], strategy?: 'mobile' | 'desktop'): Promise<PerformanceDataset>;
    private measureOne;
}
//# sourceMappingURL=performance.d.ts.map