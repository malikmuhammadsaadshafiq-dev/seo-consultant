/**
 * Backlink provider adapter (optional capability).
 *
 * Search Console exposes a limited links report and no third-party vendor is
 * assumed, so backlink analysis is strictly optional. Two rules govern this
 * module, both from the product brief:
 *
 *   1. Never fabricate backlink data. If no provider is connected, the
 *      capability reports itself unavailable and every downstream consumer
 *      skips cleanly. There is no synthetic fallback in the production path.
 *   2. Never call a link "toxic" from a single low authority score. Low DR is
 *      normal for small, legitimate sites. Suspicion requires corroborating
 *      signals, and the confidence level is always surfaced.
 */
import type { BacklinkDataset, BacklinkRecord } from '../core/types.js';
import { type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';
export type BacklinkProviderName = 'ahrefs' | 'dataforseo' | 'semrush' | 'unknown';
/**
 * Normalize a vendor backlink response.
 *
 * Field names differ per vendor, so each candidate name is tried in turn.
 * Anything that cannot be resolved to a source and target URL is dropped
 * rather than guessed at.
 */
export declare function normalizeBacklinks(raw: unknown, options: {
    provider: string;
    collectedAt: string;
}): BacklinkRecord[];
export declare function buildBacklinkDataset(records: readonly BacklinkRecord[], options: {
    provider: string;
    collectedAt: string;
    domainRating?: number;
}): BacklinkDataset;
export interface BacklinkProviderOptions {
    readonly client: ComposioClient;
    readonly resolver: ToolResolver;
    readonly provider: BacklinkProviderName;
}
export declare class BacklinkProvider {
    private readonly client;
    private readonly resolver;
    private readonly provider;
    constructor(options: BacklinkProviderOptions);
    fetch(target: string, limit?: number): Promise<BacklinkDataset>;
}
//# sourceMappingURL=backlinks.d.ts.map