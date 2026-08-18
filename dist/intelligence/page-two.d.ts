/**
 * Skill 1 - Page-2 keyword opportunities and CTR gaps.
 *
 * Positions 11-20 are the highest-leverage real estate in SEO: the site has
 * already proven relevance to Google, and the gap between position 12 and
 * position 8 is typically an on-page edit rather than a new content programme.
 *
 * The second detector here is the CTR gap - queries already ranking well that
 * earn far fewer clicks than their position should produce. Those are pure
 * title-and-description wins with no ranking change required at all, which
 * makes them the cheapest traffic in the report.
 *
 * Every finding carries a `PageOptimization`: the actual title, H1, meta
 * description and content sections to ship. The optimization is a grounded
 * draft built from observed query data; the accompanying skill prompt has
 * Claude refine the copy before it is handed to a writer.
 */
import type { Opportunity, PageOptimization, QueryPageRecord, SearchIntent } from '../core/types.js';
import { type InsightIndex, type PageInsight } from '../data/insights.js';
export interface PageTwoOptions {
    readonly index: InsightIndex;
    readonly periodDays: number;
    /** Minimum impressions for a query to be worth acting on. */
    readonly minImpressions?: number;
    readonly limit?: number;
    readonly now?: string;
}
/** Positions that define "page two". Deliberately slightly wider than 11-20. */
export declare const PAGE_TWO_RANGE: {
    readonly min: 10.5;
    readonly max: 20.5;
};
export declare function findPageTwoOpportunities(options: PageTwoOptions): Opportunity[];
/**
 * Queries that rank respectably but under-earn clicks.
 *
 * Restricted to positions 1-15: below that, "expected CTR" is so small that
 * the ratio becomes noise, and the real problem is ranking, not the snippet.
 */
export declare function findCtrGaps(options: PageTwoOptions): Opportunity[];
interface OptimizationInput {
    readonly page?: PageInsight;
    readonly path: string;
    readonly primaryQuery: string;
    readonly intent: SearchIntent;
    readonly relatedQueries: readonly QueryPageRecord[];
    readonly index: InsightIndex;
    readonly ctrFocused?: boolean;
}
/**
 * Build the shippable on-page fix.
 *
 * Everything here is grounded in observed data: the supporting keywords are
 * real queries the page already ranks for, and the content gaps are queries
 * with impressions that the page's existing headings do not address. The
 * wording is a strong draft rather than final copy - the skill prompt has
 * Claude sharpen it, which is the right split between deterministic analysis
 * and language work.
 */
export declare function buildPageOptimization(input: OptimizationInput): PageOptimization;
/**
 * Draft a title tag.
 *
 * Front-loads the exact query (position in the tag measurably affects CTR),
 * adds an intent-appropriate modifier, and stays inside the ~60 character
 * budget Google renders before truncating.
 */
export declare function draftTitle(query: string, intent: SearchIntent, currentTitle?: string): string;
/** Draft a meta description inside the ~155 character render budget. */
export declare function draftMetaDescription(query: string, intent: SearchIntent, supporting: readonly QueryPageRecord[]): string;
export {};
//# sourceMappingURL=page-two.d.ts.map