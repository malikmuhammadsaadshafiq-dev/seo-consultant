/**
 * Change detection across weekly runs.
 *
 * The difference between a report and a consultant is memory. This module
 * turns two snapshots into the four questions a client actually asks on a
 * Monday: what improved, what broke, what is new, and what did we fix?
 *
 * Everything here is pure: snapshots in, judgements out.
 */

import type {
  ChangeItem,
  ChangeState,
  MetricDelta,
  QuerySnapshotRecord,
  SearchDataset,
  Snapshot,
} from '../core/types.js';
import { formatCompact, percentChange, round, sortByDesc, take } from '../core/util.js';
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
export const CHANGE_THRESHOLDS = {
  /** Ignore queries below this many impressions in both periods. */
  minImpressions: 100,
  /** Position moves smaller than this are noise, not a trend. */
  minPositionDelta: 1.5,
  /** Click changes must clear both an absolute and a relative floor. */
  minClickDelta: 10,
  minClickDeltaPct: 15,
  /** Days a critical/high item may stay open before it is flagged overdue. */
  overdueDays: { critical: 7, high: 14, medium: 30, low: 90 },
} as const;

export function delta(current: number, previous: number | null): MetricDelta {
  return {
    current: round(current, 2),
    previous: previous === null ? null : round(previous, 2),
    delta: previous === null ? null : round(current - previous, 2),
    deltaPct: percentChange(current, previous),
  };
}

// ---------------------------------------------------------------------------
// Query-level movement
// ---------------------------------------------------------------------------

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
export function compareQueries(
  current: readonly QuerySnapshotRecord[],
  previous: readonly QuerySnapshotRecord[],
): QueryComparison[] {
  const previousByQuery = new Map(previous.map((record) => [record.query, record]));
  const comparisons: QueryComparison[] = [];

  for (const record of current) {
    const prior = previousByQuery.get(record.query);
    if (!prior) continue;
    if (
      record.impressions < CHANGE_THRESHOLDS.minImpressions &&
      prior.impressions < CHANGE_THRESHOLDS.minImpressions
    ) {
      continue;
    }
    comparisons.push({
      query: record.query,
      current: record,
      previous: prior,
      clickDelta: record.clicks - prior.clicks,
      positionDelta: round(prior.position - record.position, 2),
    });
  }
  return comparisons;
}

/** Queries that materially improved, best first. */
export function findWins(
  current: readonly QuerySnapshotRecord[],
  previous: readonly QuerySnapshotRecord[],
  limit = 5,
): ChangeItem[] {
  const improved = compareQueries(current, previous).filter(
    (item) =>
      item.positionDelta >= CHANGE_THRESHOLDS.minPositionDelta ||
      (item.clickDelta >= CHANGE_THRESHOLDS.minClickDelta &&
        (percentChange(item.current.clicks, item.previous.clicks) ?? 0) >=
          CHANGE_THRESHOLDS.minClickDeltaPct),
  );

  return take(
    sortByDesc(improved, (item) => item.clickDelta * 2 + item.positionDelta * 10),
    limit,
  ).map((item) => toChangeItem(item, 'improved'));
}

/** Queries that materially declined, worst first. */
export function findLosses(
  current: readonly QuerySnapshotRecord[],
  previous: readonly QuerySnapshotRecord[],
  limit = 5,
): ChangeItem[] {
  const declined = compareQueries(current, previous).filter(
    (item) =>
      item.positionDelta <= -CHANGE_THRESHOLDS.minPositionDelta ||
      (item.clickDelta <= -CHANGE_THRESHOLDS.minClickDelta &&
        (percentChange(item.current.clicks, item.previous.clicks) ?? 0) <=
          -CHANGE_THRESHOLDS.minClickDeltaPct),
  );

  return take(
    sortByDesc(declined, (item) => -(item.clickDelta * 2 + item.positionDelta * 10)),
    limit,
  ).map((item) => toChangeItem(item, 'declining'));
}

function toChangeItem(item: QueryComparison, state: ChangeState): ChangeItem {
  const clicksMoved = Math.abs(item.clickDelta) >= CHANGE_THRESHOLDS.minClickDelta;
  const metric = clicksMoved ? 'clicks' : 'position';
  const currentValue = clicksMoved ? item.current.clicks : item.current.position;
  const previousValue = clicksMoved ? item.previous.clicks : item.previous.position;

  const positionPhrase =
    item.positionDelta >= 0
      ? `moved up ${round(Math.abs(item.positionDelta), 1)} to position ${round(item.current.position, 1)}`
      : `dropped ${round(Math.abs(item.positionDelta), 1)} to position ${round(item.current.position, 1)}`;
  const clickPhrase =
    item.clickDelta >= 0
      ? `+${formatCompact(item.clickDelta)} clicks`
      : `${formatCompact(item.clickDelta)} clicks`;

  return {
    label: item.query,
    detail: `${positionPhrase}, ${clickPhrase} (${formatCompact(item.current.impressions)} impressions)`,
    query: item.query,
    url: item.current.topPage,
    metric,
    current: round(currentValue, 2),
    previous: round(previousValue, 2),
    delta: round(currentValue - previousValue, 2),
    state,
  };
}

/**
 * Pages that lost significant traffic - the decay signal.
 *
 * Tracked separately from queries because page-level decay usually means the
 * content is stale or a competitor refreshed theirs, which calls for a content
 * update rather than a keyword-level tweak.
 */
export function findDecayingPages(
  current: SearchDataset,
  previous: Snapshot | null,
  limit = 5,
): ChangeItem[] {
  if (!previous) return [];
  const previousByPage = new Map(previous.pages.map((page) => [page.page, page]));
  const decaying: ChangeItem[] = [];

  for (const page of current.pages) {
    const prior = previousByPage.get(page.page);
    if (!prior || prior.clicks < CHANGE_THRESHOLDS.minClickDelta) continue;
    const clickDelta = page.clicks - prior.clicks;
    const pct = percentChange(page.clicks, prior.clicks) ?? 0;
    if (clickDelta > -CHANGE_THRESHOLDS.minClickDelta || pct > -20) continue;

    decaying.push({
      label: page.page,
      detail: `${formatCompact(prior.clicks)} → ${formatCompact(page.clicks)} clicks (${round(pct, 0)}%)`,
      url: page.page,
      metric: 'clicks',
      current: page.clicks,
      previous: prior.clicks,
      delta: clickDelta,
      state: 'declining',
    });
  }

  return take(
    sortByDesc(decaying, (item) => -item.delta),
    limit,
  );
}

// ---------------------------------------------------------------------------
// Ledger-driven lifecycle
// ---------------------------------------------------------------------------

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
export function reconcileLedger(
  ledger: Ledger,
  observed: readonly { id: string; kind: LedgerItem['kind']; priority?: string; title?: string }[],
  now: string,
): LedgerUpdate {
  const items: Record<string, LedgerItem> = { ...ledger.items };
  const observedIds = new Set(observed.map((item) => item.id));
  const newIds: string[] = [];

  for (const item of observed) {
    const existing = items[item.id];
    if (!existing || existing.status === 'resolved') {
      // A previously-resolved item that reappears is a regression: restart its
      // clock rather than inheriting a months-old firstSeen.
      if (!existing) newIds.push(item.id);
      items[item.id] = {
        id: item.id,
        kind: item.kind,
        firstSeen: existing?.status === 'resolved' ? now : (existing?.firstSeen ?? now),
        lastSeen: now,
        status: 'open',
        priority: item.priority,
        title: item.title,
      };
    } else {
      items[item.id] = { ...existing, lastSeen: now, priority: item.priority ?? existing.priority };
    }
  }

  const resolved: LedgerItem[] = [];
  for (const [id, item] of Object.entries(items)) {
    if (item.status === 'open' && !observedIds.has(id)) {
      const resolvedItem: LedgerItem = { ...item, status: 'resolved', resolvedAt: now };
      items[id] = resolvedItem;
      resolved.push(resolvedItem);
    }
  }

  const overdue = Object.values(items).filter(
    (item) => item.status === 'open' && isOverdue(item, now),
  );

  return { ledger: { items }, resolved, overdue, newIds };
}

export function isOverdue(item: LedgerItem, now: string): boolean {
  const priority = (item.priority ?? 'medium') as keyof typeof CHANGE_THRESHOLDS.overdueDays;
  const allowedDays = CHANGE_THRESHOLDS.overdueDays[priority] ?? 30;
  const ageMs = new Date(now).getTime() - new Date(item.firstSeen).getTime();
  return ageMs > allowedDays * 86_400_000;
}

/** How long an item has been open, in whole days. */
export function ageInDays(item: LedgerItem, now: string): number {
  return Math.floor((new Date(now).getTime() - new Date(item.firstSeen).getTime()) / 86_400_000);
}

/** Classify one item's lifecycle state for display. */
export function resolveState(
  id: string,
  ledger: Ledger,
  now: string,
  movement?: { current: number; previous: number | null; higherIsBetter: boolean },
): ChangeState {
  const item = ledger.items[id];
  if (!item) return 'new';
  if (item.status === 'resolved') return 'resolved';
  if (isOverdue(item, now)) return 'overdue';

  if (movement && movement.previous !== null) {
    const change = movement.current - movement.previous;
    const magnitude = Math.abs(change);
    const base = Math.abs(movement.previous);
    if (base > 0 && magnitude / base >= 0.1) {
      const improved = movement.higherIsBetter ? change > 0 : change < 0;
      return improved ? 'improved' : 'declining';
    }
  }
  return 'unchanged';
}

export function resolvedIssuesToChangeItems(resolved: readonly LedgerItem[]): ChangeItem[] {
  return resolved.map((item) => ({
    label: item.title ?? item.id,
    detail: 'No longer detected — treated as resolved.',
    metric: 'status',
    current: 0,
    previous: 1,
    delta: -1,
    state: 'resolved' as const,
  }));
}

export function overdueToChangeItems(overdue: readonly LedgerItem[], now: string): ChangeItem[] {
  return overdue.map((item) => {
    const days = ageInDays(item, now);
    return {
      label: item.title ?? item.id,
      detail: `Open for ${days} days at ${item.priority ?? 'medium'} priority and still unresolved.`,
      metric: 'days-open',
      current: days,
      previous: 0,
      delta: days,
      state: 'overdue' as const,
    };
  });
}
