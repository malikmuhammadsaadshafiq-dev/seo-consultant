/**
 * Skill 7 - The weekly SEO consultant report.
 *
 * Answers one question: what happened last week, and what should we do next?
 *
 * Editorial rules encoded here:
 *   - The top three priorities come first. A busy reader who stops after the
 *     first screen should still have got the most valuable part.
 *   - Every recommendation carries its evidence inline. No claim appears
 *     without the number behind it.
 *   - Modeled figures are labelled as modeled. Observed figures are not
 *     hedged. The reader must always be able to tell which is which.
 *   - Sections with nothing to report are omitted rather than padded.
 */
import type { AnalysisResult, Evidence, Opportunity } from '../core/types.js';
export interface ReportOptions {
    readonly analysis: AnalysisResult;
    readonly siteName: string;
    /** Include the full appendix of every finding, not just the highlights. */
    readonly detailed?: boolean;
}
export declare function renderWeeklyReport(options: ReportOptions): string;
export declare function renderEvidenceList(evidence: readonly Evidence[]): string;
/** Render the shippable deliverable attached to an opportunity. */
export declare function renderAction(opportunity: Opportunity): string;
//# sourceMappingURL=weekly-report.d.ts.map