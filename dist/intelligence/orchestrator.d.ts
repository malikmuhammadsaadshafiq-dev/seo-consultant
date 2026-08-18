/**
 * The SEO orchestrator.
 *
 * Runs the full intelligence loop over one normalized dataset and returns a
 * single coherent `AnalysisResult`. Everything downstream - the report, the
 * dashboard, the calendar file - renders that one object, which is why the
 * numbers can never disagree between surfaces.
 *
 * Ordering is not arbitrary. Clusters must exist before the calendar can
 * propose content, technical issues must exist before health can be scored,
 * and the ledger must be reconciled last so that state transitions are
 * computed against the complete set of findings.
 */
import type { AnalysisResult, CalendarEntry, MetricDelta, Opportunity, RunMode, SeoDataset, Snapshot, TechnicalIssue } from '../core/types.js';
import { type InsightIndex } from '../data/insights.js';
import type { Ledger } from '../state/store.js';
export interface RunOptions {
    readonly dataset: SeoDataset;
    readonly mode: RunMode;
    readonly previousSnapshot: Snapshot | null;
    readonly existingCalendar: readonly CalendarEntry[];
    readonly ledger: Ledger;
    readonly minImpressions?: number;
    readonly now?: string;
}
export interface RunResult {
    readonly analysis: AnalysisResult;
    readonly calendar: readonly CalendarEntry[];
    readonly ledger: Ledger;
    readonly index: InsightIndex;
}
export declare function runAnalysis(options: RunOptions): RunResult;
/**
 * Choose the three things that actually matter this week.
 *
 * Technical issues are converted into comparable opportunities so that a
 * critical canonical bug can outrank a large content opportunity - which is
 * correct, because losing existing traffic beats gaining new traffic.
 *
 * The result is deliberately diversified: three variations of the same
 * keyword fix would technically be the top three scores while being useless
 * as a week's plan.
 */
export declare function selectTopPriorities(opportunities: readonly Opportunity[], issues: readonly TechnicalIssue[]): Opportunity[];
/** Build the immutable snapshot for this run. */
export declare function buildSnapshot(input: {
    dataset: SeoDataset;
    analysis: AnalysisResult;
    index: InsightIndex;
    mode: RunMode;
    /** Cap stored rows so state files stay small over years of weekly runs. */
    maxRows?: number;
}): Snapshot;
/** Metric delta for a single named metric, exported for report rendering. */
export declare function metricDelta(current: number, previous: number | null): MetricDelta;
//# sourceMappingURL=orchestrator.d.ts.map