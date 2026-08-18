/**
 * The prioritization engine.
 *
 * There is exactly one of these, and every skill routes through it. That is a
 * deliberate architectural constraint: if each skill scored its own findings,
 * a "high priority" technical issue and a "high priority" content gap would
 * mean different things, the top-3 list would be incomparable, and the user
 * would quietly stop trusting the ordering.
 *
 * The score is a weighted sum of normalized factors, every one of which is
 * retained on the result. Nothing is a black box: `rationale` is generated
 * from the factors that actually moved the number, so the explanation can
 * never drift from the computation.
 */
import type { EffortLevel, Priority, PriorityAssessment, SearchIntent } from '../core/types.js';
/**
 * Factor weights.
 *
 * Opportunity size and ranking proximity dominate because they are the two
 * levers that most reliably convert effort into traffic. Revenue outranks raw
 * conversion count because a page earning $40/session deserves attention over
 * one converting more often at $2. Effort is a genuine input, not a
 * tie-breaker: a trivial fix worth 200 clicks beats a rewrite worth 260.
 */
export declare const FACTOR_WEIGHTS: {
    readonly opportunitySize: 0.26;
    readonly rankingProximity: 0.22;
    readonly commercialIntent: 0.14;
    readonly revenueValue: 0.14;
    readonly conversionValue: 0.08;
    readonly severity: 0.1;
    readonly effort: 0.06;
};
export interface PriorityInput {
    /** Impressions (or equivalent reach) for the opportunity in the period. */
    readonly impressions?: number;
    /** Current average position, when the item is keyword-shaped. */
    readonly position?: number;
    /** Position the fix would plausibly reach. Defaults to page-one mid. */
    readonly targetPosition?: number;
    readonly intent?: SearchIntent;
    /** Modeled incremental monthly clicks. */
    readonly estimatedMonthlyClicks?: number;
    /** Modeled incremental monthly revenue. */
    readonly estimatedMonthlyRevenue?: number;
    /** Observed conversion rate of the affected page, 0-1. */
    readonly conversionRate?: number;
    /** Intrinsic severity, for technical issues. */
    readonly severity?: Priority;
    readonly effort: EffortLevel;
    /** Organic clicks currently at risk, for technical issues. */
    readonly trafficAtRisk?: number;
    /** Site-wide clicks in the period, used to scale traffic-at-risk. */
    readonly siteClicks?: number;
}
/**
 * Score an opportunity and explain the score.
 *
 * Factors that do not apply to a given item (no revenue data, no position) are
 * omitted entirely rather than scored as zero. Scoring an unmeasurable factor
 * as zero would systematically punish every item on sites without GA4, which
 * would be an artefact of the tooling rather than a fact about the site.
 */
export declare function assessPriority(input: PriorityInput): PriorityAssessment;
/**
 * How close a ranking is to a meaningful improvement.
 *
 * Peaks at positions 8-14. Below that there is little headroom left; far
 * beyond it, a single content edit rarely moves the needle and the honest
 * recommendation is a larger investment.
 */
export declare function rankingProximityScore(position: number, targetPosition?: number): number;
export declare function comparePriority(a: PriorityAssessment, b: PriorityAssessment): number;
export declare function priorityRank(priority: Priority): number;
/** Infer effort from the shape of the work. Keeps callers consistent. */
export declare function inferEffort(kind: 'metadata' | 'content-edit' | 'new-content' | 'dev' | 'link'): EffortLevel;
//# sourceMappingURL=prioritization.d.ts.map