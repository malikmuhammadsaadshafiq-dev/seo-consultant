/**
 * Skill 3 - The dynamic, persistent content calendar.
 *
 * The failure mode this module exists to prevent: a calendar that only ever
 * grows. A naive implementation re-runs the analysis every Monday, appends
 * whatever it finds, and within two months the user has 180 "high priority"
 * content ideas and has stopped opening the file.
 *
 * So the calendar is reconciled, not regenerated. Every Monday each existing
 * entry is re-examined against fresh data and one of these happens:
 *
 *   - still a real opportunity  -> priority and reason refreshed, status kept
 *   - the keyword now ranks well -> moved to MONITORING, dropped from the queue
 *   - the opportunity vanished   -> DEPRIORITIZED with the reason recorded
 *   - the work was published     -> post-publication performance measured
 *
 * Human-owned state is sacred. Once someone sets an entry to IN_PROGRESS or
 * PUBLISHED, no automated pass may silently overwrite that. The system may
 * add history and measure results, but the status belongs to the person.
 */
import type { CalendarEntry, CalendarStatus, ContentBrief, Opportunity, SearchIntent, TopicCluster } from '../core/types.js';
import { type InsightIndex } from '../data/insights.js';
export interface CalendarBuildOptions {
    readonly index: InsightIndex;
    readonly clusters: readonly TopicCluster[];
    readonly opportunities: readonly Opportunity[];
    readonly existing: readonly CalendarEntry[];
    readonly periodDays: number;
    readonly now?: string;
    /** Publishing cadence used to space out recommended dates. */
    readonly itemsPerWeek?: number;
}
/**
 * Merge fresh proposals into the existing calendar.
 *
 * This is the heart of the module. Ordering matters: existing entries are
 * processed first so that their identity, creation date and human-set status
 * survive; only then are genuinely new proposals appended.
 */
export declare function reconcileCalendar(options: CalendarBuildOptions): CalendarEntry[];
export declare function buildContentBrief(input: {
    primaryKeyword: string;
    supporting: readonly string[];
    intent: SearchIntent;
    pillar?: string;
    pillarUrl?: string;
    commercialTarget?: string;
}): ContentBrief;
/** Entries that are actionable right now, highest priority first. */
export declare function activeEntries(entries: readonly CalendarEntry[], limit?: number): CalendarEntry[];
export declare function calendarStats(entries: readonly CalendarEntry[]): Record<CalendarStatus, number>;
//# sourceMappingURL=calendar.d.ts.map