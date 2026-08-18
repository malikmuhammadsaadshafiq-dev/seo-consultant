/**
 * Skill 6 - Backlink intelligence.
 *
 * Optional by design. When no provider is connected this module is not called
 * at all and the capability layer reports the gap honestly. There is no
 * fallback that estimates, models or otherwise invents link data - a made-up
 * backlink profile is worse than none, because it looks actionable.
 *
 * On toxicity: the brief is explicit, and it is correct. A low domain rating
 * is not evidence of a bad link. Most legitimate small sites have low DR, and
 * disavowing them is actively harmful. A link is only flagged as suspicious
 * when several independent signals agree, and the confidence level and the
 * specific signals are always shown so a human can overrule the judgement.
 */
import type { BacklinkAnalysis, BacklinkDataset, SuspiciousLink } from '../core/types.js';
import type { InsightIndex } from '../data/insights.js';
export interface BacklinkAnalysisOptions {
    readonly dataset: BacklinkDataset;
    readonly previous?: BacklinkDataset;
    readonly index: InsightIndex;
    readonly siteDomain: string;
}
export declare function analyzeBacklinks(options: BacklinkAnalysisOptions): BacklinkAnalysis;
/**
 * Flag domains only when multiple independent signals agree.
 *
 * The scoring is deliberately conservative: a domain needs at least two
 * distinct signals to appear at all, and `high` confidence requires four.
 * Even then the recommendation is to review, never to disavow automatically -
 * disavowing a legitimate link is a self-inflicted ranking loss that is hard
 * to detect and slow to reverse.
 */
export declare function findSuspiciousDomains(dataset: BacklinkDataset): SuspiciousLink[];
/** The message shown wherever backlink analysis would appear but cannot run. */
export declare const BACKLINKS_UNAVAILABLE_MESSAGE: string;
//# sourceMappingURL=backlinks.d.ts.map