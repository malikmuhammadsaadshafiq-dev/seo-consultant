/**
 * The SEO Health Score.
 *
 * A single 0-100 number is only useful if the user can see exactly why they
 * got it. Every category here is computed from observed data with a stated
 * rule, carries the evidence that produced it, and explains itself in a
 * sentence. There is no arbitrary constant that says "start everyone at 70".
 *
 * Categories whose underlying capability is not connected are marked
 * `measured: false` and their weight is redistributed across the rest. A site
 * without GA4 is not penalised for lacking GA4 - it is scored on what is
 * actually known about it.
 */
import type { HealthCategoryId, HealthScore, TechnicalIssue } from '../core/types.js';
import { type InsightIndex } from '../data/insights.js';
/** Baseline weights. Redistributed proportionally when a category is unmeasured. */
export declare const CATEGORY_WEIGHTS: Record<HealthCategoryId, number>;
export declare const HEALTH_METHODOLOGY: string;
export interface HealthInput {
    readonly index: InsightIndex;
    readonly technicalIssues: readonly TechnicalIssue[];
    readonly cannibalizationCount: number;
    readonly contentGapCount: number;
    readonly orphanCount: number;
    /** Previous run's per-category scores, for deltas. */
    readonly previous?: Readonly<Partial<Record<HealthCategoryId, number>>>;
    readonly hasCrawl: boolean;
    readonly hasPerformance: boolean;
    /**
     * Timestamp for this computation. Supplied by the caller rather than read
     * from the clock so that the same inputs always produce byte-identical
     * output - which is what makes snapshots comparable and the generated
     * examples reproducible in CI.
     */
    readonly now?: string;
}
export declare function computeHealthScore(input: HealthInput): HealthScore;
export declare function toGrade(score: number): HealthScore['grade'];
/** Extract per-category scores for storage in a snapshot. */
export declare function categoryScores(health: HealthScore): Partial<Record<HealthCategoryId, number>>;
//# sourceMappingURL=health.d.ts.map