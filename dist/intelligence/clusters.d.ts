/**
 * Skill 2 - Content clusters (hub and spoke) and cannibalization.
 *
 * Clusters are built from the site's *own* Search Console queries rather than
 * from a keyword tool's idea of a topic. That distinction is the whole point:
 * a generic tool tells you what the market searches for, while this tells you
 * what Google already associates with this site - which is where incremental
 * effort actually compounds.
 *
 * The algorithm is intentionally simple and explainable:
 *
 *   1. Score every token by the impressions of the queries containing it.
 *   2. Take the strongest tokens as candidate pillars.
 *   3. Attach each query to its best-matching pillar.
 *   4. Group each pillar's queries into spokes by token similarity.
 *   5. A spoke with real demand and no page dedicated to it is a gap.
 *
 * A clever black-box clustering algorithm would be harder to justify to a
 * client, and "why is this in that cluster?" is a question people ask.
 */
import type { CannibalizationSignal, TopicCluster } from '../core/types.js';
import { type InsightIndex, type QueryInsight } from '../data/insights.js';
export interface ClusterOptions {
    readonly index: InsightIndex;
    readonly minImpressions?: number;
    /** Maximum clusters to return, strongest first. */
    readonly maxClusters?: number;
}
export declare function buildClusters(options: ClusterOptions): TopicCluster[];
/**
 * Choose pillar tokens by impression-weighted frequency.
 *
 * Weighting by impressions rather than raw query count keeps the clusters
 * aligned with actual demand: fifty near-duplicate long-tail queries should
 * not outweigh one term carrying most of the site's visibility.
 */
export declare function selectPillarTokens(queries: readonly QueryInsight[], limit?: number): string[];
/**
 * Detect two or more URLs competing for the same query.
 *
 * The bar is deliberately high. Multiple URLs appearing for one query is
 * normal and usually harmless - Google picks one. It only matters when both
 * pages have meaningful impressions *and* both rank poorly enough that the
 * split is plausibly the cause.
 */
export declare function findCannibalization(queries: readonly QueryInsight[], index: InsightIndex, options?: {
    minImpressions?: number;
}): CannibalizationSignal[];
//# sourceMappingURL=clusters.d.ts.map