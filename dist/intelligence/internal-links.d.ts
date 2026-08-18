/**
 * Skill 5 - Internal linking engine.
 *
 * The job is to route authority from pages that earn attention to pages that
 * earn money, and to do it in a way an editor would actually accept.
 *
 * Relevance is established from data rather than guessed: a link is proposed
 * only when the source page already ranks for queries that overlap what the
 * target page ranks for. That shared query footprint is Google's own evidence
 * that the two pages are topically related, which makes the link contextual by
 * construction instead of by hope.
 *
 * Three constraints keep the output usable:
 *   - Anchors are varied. Repeating one exact-match phrase across thirty pages
 *     is a recognisable footprint and reads badly to humans.
 *   - Existing links are never re-proposed.
 *   - Each source page is capped, so no page becomes a link farm.
 */
import type { CrawledPage, InternalLinkRecommendation } from '../core/types.js';
import type { InsightIndex } from '../data/insights.js';
export interface InternalLinkOptions {
    readonly index: InsightIndex;
    readonly crawledPages: readonly CrawledPage[];
    /** Maximum recommendations to return overall. */
    readonly limit?: number;
    /** Maximum new links proposed per source page. */
    readonly maxPerSource?: number;
}
export declare function findInternalLinkOpportunities(options: InternalLinkOptions): InternalLinkRecommendation[];
/**
 * Count pages the crawl found no inbound links for, restricted to pages that
 * actually receive impressions. Feeds the internal-linking health category.
 */
export declare function countOrphanLikePages(index: InsightIndex): number;
//# sourceMappingURL=internal-links.d.ts.map