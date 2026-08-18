/**
 * Skill 4 - Technical SEO audit.
 *
 * Any crawler can emit four hundred findings. That is not useful; it is a
 * denial-of-service attack on the reader's attention. The design constraint
 * here is that every issue must be worth someone's afternoon.
 *
 * Three rules enforce that:
 *
 *   1. Issues are grouped by *type*, not by URL. "Missing meta description on
 *      34 pages" is one ticket, not thirty-four.
 *   2. Severity is a function of organic traffic at risk. The same missing H1
 *      is critical on a page with 4,000 clicks and cosmetic on one with none.
 *   3. Every issue ships a developer ticket with acceptance criteria, so the
 *      output is work that can be assigned rather than a complaint.
 */
import type { CrawledPage, TechnicalIssue } from '../core/types.js';
import type { InsightIndex, PageInsight } from '../data/insights.js';
export interface TechnicalAuditOptions {
    readonly index: InsightIndex;
    readonly pages: readonly CrawledPage[];
    readonly now?: string;
    /** Total organic clicks in the period, used to scale severity. */
    readonly siteClicks?: number;
}
export declare function auditTechnical(options: TechnicalAuditOptions): TechnicalIssue[];
/** Expose a page's clicks for severity calculations in tests. */
export declare function trafficFor(page: PageInsight | undefined): number;
//# sourceMappingURL=technical.d.ts.map