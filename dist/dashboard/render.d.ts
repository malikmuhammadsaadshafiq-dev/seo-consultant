/**
 * Skill 8 - The live SEO dashboard.
 *
 * Produces one self-contained HTML file: no CDN, no build step, no network
 * access required. It has to open from a laptop on a plane and still be
 * something an agency would put in front of a client.
 *
 * Structure follows the order a reader actually needs:
 *   health -> what changed -> what to do -> the detail behind each claim.
 *
 * Every number rendered here comes from the `AnalysisResult`. The dashboard
 * has no analysis logic of its own, which is what guarantees it agrees with
 * the markdown report and the content calendar.
 */
import type { AnalysisResult, Snapshot } from '../core/types.js';
export interface DashboardOptions {
    readonly analysis: AnalysisResult;
    readonly siteName: string;
    /** Historical snapshots, oldest first, for trend charts. */
    readonly history?: readonly Snapshot[];
}
export declare function renderDashboard(options: DashboardOptions): string;
/** Exposed for tests: total impressions represented on the dashboard. */
export declare function dashboardImpressionTotal(analysis: AnalysisResult): number;
//# sourceMappingURL=render.d.ts.map