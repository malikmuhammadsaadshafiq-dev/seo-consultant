/**
 * Change detection across weekly runs.
 *
 * The difference between a report and a consultant is memory. This module
 * turns two snapshots into the four questions a client actually asks on a
 * Monday: what improved, what broke, what is new, and what did we fix?
 *
 * Everything here is pure: snapshots in, judgements out.
 */
import type { ChangeItem, ChangeState, MetricDelta, QuerySnapshotRecord, SearchDataset, Snapshot } from '../core/types.js';
import type { Ledger, LedgerItem } from './store.js';
/**
 * Thresholds that separate signal from noise.
 *
 * Search Console data is inherently jittery: positions wobble by fractions
 * daily, and a query with 12 impressions can swing 300% on one extra click.
 * Without minimums, every weekly report would be an unreadable wall of
 * meaningless movement. These floors are what make "wins" and "losses" mean
 * something a human would agree with.
 */
export declare const CHANGE_THRESHOLDS: {
    /** Ignore queries below this many impressions in both periods. */
    readonly minImpressions: 100;
    /** Position moves smaller than this are noise, not a trend. */
    readonly minPositionDelta: 1.5;
    /** Click changes must clear both an absolute and a relative floor. */
    readonly minClickDelta: 10;
    readonly minClickDeltaPct: 15;
    /** Days a critical/high item may stay open before it is flagged overdue. */
    readonly overdueDays: {
        readonly critical: 7;
        readonly high: 14;
        readonly medium: 30;
        readonly low: 90;
    };
};
export declare function delta(current: number, previous: number | null): MetricDelta;
interface QueryComparison {
    readonly query: string;
    readonly current: QuerySnapshotRecord;
    readonly previous: QuerySnapshotRecord;
    readonly clickDelta: number;
    readonly positionDelta: number;
}
/**
 * Pair up queries present in both periods.
 *
 * Note the sign convention: `positionDelta` is positive when a query *moved
 * up* (position 12 -> 8 gives +4), because "position improved by 4" is how a
 * person reads it, even though the raw number went down.
 */
export declare function compareQueries(current: readonly QuerySnapshotRecord[], previous: readonly QuerySnapshotRecord[]): QueryComparison[];
/** Queries that materially improved, best first. */
export declare function findWins(current: readonly QuerySnapshotRecord[], previous: readonly QuerySnapshotRecord[], limit?: number): ChangeItem[];
/** Queries that materially declined, worst first. */
export declare function findLosses(current: readonly QuerySnapshotRecord[], previous: readonly QuerySnapshotRecord[], limit?: number): ChangeItem[];
/**
 * Pages that lost significant traffic - the decay signal.
 *
 * Tracked separately from queries because page-level decay usually means the
 * content is stale or a competitor refreshed theirs, which calls for a content
 * update rather than a keyword-level tweak.
 */
export declare function findDecayingPages(current: SearchDataset, previous: Snapshot | null, limit?: number): ChangeItem[];
export interface LedgerUpdate {
    readonly ledger: Ledger;
    /** Items present last run but absent now - i.e. fixed. */
    readonly resolved: readonly LedgerItem[];
    /** Items open longer than their priority allows. */
    readonly overdue: readonly LedgerItem[];
    /** Items seen for the first time this run. */
    readonly newIds: readonly string[];
}
/**
 * Reconcile the open-item ledger against what this run found.
 *
 * An item that disappears is treated as resolved. That is the right default:
 * these detectors are deterministic, so a technical issue that no longer
 * appears has genuinely stopped being detectable - usually because someone
 * fixed it.
 */
export declare function reconcileLedger(ledger: Ledger, observed: readonly {
    id: string;
    kind: LedgerItem['kind'];
    priority?: string;
    title?: string;
}[], now: string): LedgerUpdate;
export declare function isOverdue(item: LedgerItem, now: string): boolean;
/** How long an item has been open, in whole days. */
export declare function ageInDays(item: LedgerItem, now: string): number;
/** Classify one item's lifecycle state for display. */
export declare function resolveState(id: string, ledger: Ledger, now: string, movement?: {
    current: number;
    previous: number | null;
    higherIsBetter: boolean;
}): ChangeState;
export declare function resolvedIssuesToChangeItems(resolved: readonly LedgerItem[]): ChangeItem[];
export declare function overdueToChangeItems(overdue: readonly LedgerItem[], now: string): ChangeItem[];
export {};
//# sourceMappingURL=history.d.ts.map