import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildFixtureDataset } from '../fixtures/dataset.js';
import { buildInsightIndex } from '../../src/data/insights.js';
import { buildClusters } from '../../src/intelligence/clusters.js';
import { findPageTwoOpportunities } from '../../src/intelligence/page-two.js';
import {
  reconcileCalendar,
  activeEntries,
  calendarStats,
} from '../../src/intelligence/calendar.js';
import {
  ageInDays,
  compareQueries,
  findLosses,
  findWins,
  isOverdue,
  reconcileLedger,
  resolveState,
} from '../../src/state/history.js';
import { StateStore } from '../../src/state/store.js';
import type { CalendarEntry, QuerySnapshotRecord, Snapshot } from '../../src/core/types.js';
import { isSeoError, type SeoError } from '../../src/core/errors.js';

const dataset = buildFixtureDataset();
const index = buildInsightIndex(dataset);
const clusters = buildClusters({ index, minImpressions: 20 });
const opportunities = findPageTwoOpportunities({ index, periodDays: 7, minImpressions: 50 });

const NOW = '2025-03-10T08:00:00.000Z';
const LATER = '2025-03-17T08:00:00.000Z';

function buildCalendar(existing: readonly CalendarEntry[] = [], now = NOW): CalendarEntry[] {
  return reconcileCalendar({
    index,
    clusters,
    opportunities,
    existing,
    periodDays: 7,
    now,
  });
}

describe('content calendar reconciliation', () => {
  it('creates entries from content gaps and page-2 opportunities', () => {
    const calendar = buildCalendar();
    expect(calendar.length).toBeGreaterThan(0);
    expect(calendar.some((entry) => entry.action === 'CREATE')).toBe(true);
    expect(calendar.some((entry) => entry.action === 'UPDATE')).toBe(true);
  });

  it('recommends UPDATE, never CREATE, when a page already ranks for the keyword', () => {
    const calendar = buildCalendar();
    const flagship = calendar.find((entry) => entry.primaryKeyword === 'best running shoes');
    expect(flagship?.action).toBe('UPDATE');
    expect(flagship?.existingUrl).toBe('/blog/best-running-shoes');
  });

  it('captures a baseline so lift can be measured later', () => {
    const calendar = buildCalendar();
    for (const entry of calendar) {
      expect(entry.baseline).toBeDefined();
      expect(entry.baseline?.capturedAt).toBe(NOW);
    }
  });

  it('is idempotent: re-running with the same data creates no duplicates', () => {
    const first = buildCalendar();
    const second = buildCalendar(first, LATER);
    expect(second.length).toBe(first.length);
    expect(new Set(second.map((entry) => entry.id)).size).toBe(second.length);
  });

  it('preserves creation date and id across runs', () => {
    const first = buildCalendar();
    const second = buildCalendar(first, LATER);
    const before = first[0];
    const after = second.find((entry) => entry.id === before?.id);
    expect(after?.createdAt).toBe(before?.createdAt);
    expect(after?.updatedAt).toBe(LATER);
  });

  it('never overwrites a human-set status', () => {
    const first = buildCalendar();
    const target = first.find((entry) => entry.action === 'CREATE');
    expect(target).toBeDefined();

    const humanEdited = first.map((entry) =>
      entry.id === target?.id ? { ...entry, status: 'IN_PROGRESS' as const } : entry,
    );

    const second = buildCalendar(humanEdited, LATER);
    const after = second.find((entry) => entry.id === target?.id);
    expect(after?.status).toBe('IN_PROGRESS');
  });

  it('retires a CREATE entry once the keyword reaches page 1', () => {
    // Seed a calendar entry for a keyword, then present data where it ranks 8th.
    const seeded: CalendarEntry = {
      id: 'cal_test_flatfeet',
      topic: 'Running Shoes for Flat Feet',
      primaryKeyword: 'best running shoes',
      supportingKeywords: [],
      intent: 'commercial',
      action: 'CREATE',
      priority: 'high',
      priorityScore: 80,
      reason: 'No dedicated page.',
      suggestedTitle: 'Running Shoes for Flat Feet',
      targetAudience: 'Runners',
      recommendedDate: '2025-03-12',
      internalLinkTargets: [],
      status: 'IDEA',
      createdAt: NOW,
      updatedAt: NOW,
      history: [],
      baseline: { capturedAt: NOW, impressions: 12400, clicks: 62, position: 18.2 },
    };

    // In the fixture, "best running shoes" ranks 12.4 — simulate improvement
    // by building an index where it now ranks 8.
    const improved = buildFixtureDataset();
    const improvedIndex = buildInsightIndex({
      ...improved,
      search: {
        ...improved.search,
        queries: improved.search.queries.map((query) =>
          query.query === 'best running shoes' ? { ...query, position: 8 } : query,
        ),
      },
    });

    const calendar = reconcileCalendar({
      index: improvedIndex,
      clusters: buildClusters({ index: improvedIndex, minImpressions: 20 }),
      opportunities: [],
      existing: [seeded],
      periodDays: 7,
      now: LATER,
    });

    const after = calendar.find((entry) => entry.id === 'cal_test_flatfeet');
    expect(after?.status).toBe('MONITORING');
    expect(after?.action).toBe('WAIT');
    // The reason it was retired must be recorded, not silently applied.
    expect(after?.history.at(-1)?.reason).toMatch(/position 8/);
  });

  it('deprioritizes an entry whose opportunity vanished, recording why', () => {
    const orphaned: CalendarEntry = {
      id: 'cal_test_ghost',
      topic: 'A Topic That No Longer Appears',
      primaryKeyword: 'no longer searched anywhere',
      supportingKeywords: [],
      intent: 'informational',
      action: 'CREATE',
      priority: 'medium',
      priorityScore: 50,
      reason: 'Was an opportunity once.',
      suggestedTitle: 'Gone',
      targetAudience: 'Nobody',
      recommendedDate: '2025-03-12',
      internalLinkTargets: [],
      status: 'IDEA',
      createdAt: NOW,
      updatedAt: NOW,
      history: [],
    };

    const calendar = buildCalendar([orphaned], LATER);
    const after = calendar.find((entry) => entry.id === 'cal_test_ghost');
    expect(after?.status).toBe('DEPRIORITIZED');
    expect(after?.history.at(-1)?.reason).toMatch(/no longer/i);
  });

  it('measures performance for published entries instead of changing them', () => {
    const published: CalendarEntry = {
      id: 'cal_test_published',
      topic: 'Best Running Shoes',
      primaryKeyword: 'best running shoes',
      supportingKeywords: [],
      intent: 'commercial',
      action: 'UPDATE',
      priority: 'high',
      priorityScore: 80,
      reason: 'Shipped.',
      suggestedTitle: 'Best Running Shoes',
      targetAudience: 'Runners',
      recommendedDate: '2025-03-01',
      internalLinkTargets: [],
      status: 'PUBLISHED',
      createdAt: NOW,
      updatedAt: NOW,
      history: [],
      baseline: { capturedAt: NOW, impressions: 30000, clicks: 800, position: 15 },
    };

    const calendar = buildCalendar([published], LATER);
    const after = calendar.find((entry) => entry.id === 'cal_test_published');
    expect(after?.status).toBe('PUBLISHED');
    expect(after?.performanceAfter).toBeDefined();
    // Fixture has 1,102 clicks at position 12.4 vs a baseline of 800 at 15.
    expect(after?.performanceAfter?.clicksDelta).toBeGreaterThan(0);
    expect(after?.performanceAfter?.positionDelta).toBeGreaterThan(0);
  });

  it('spaces recommended dates by the publishing cadence', () => {
    const calendar = reconcileCalendar({
      index,
      clusters,
      opportunities,
      existing: [],
      periodDays: 7,
      now: NOW,
      itemsPerWeek: 2,
    });
    const dates = activeEntries(calendar, 6).map((entry) => entry.recommendedDate);
    expect(new Set(dates).size).toBeGreaterThan(1);
  });

  it('summarises status counts', () => {
    const stats = calendarStats(buildCalendar());
    const total = Object.values(stats).reduce((acc, value) => acc + value, 0);
    expect(total).toBe(buildCalendar().length);
  });
});

describe('change detection', () => {
  const previous: QuerySnapshotRecord[] = [
    { query: 'improving', clicks: 100, impressions: 5000, ctr: 0.02, position: 14 },
    { query: 'declining', clicks: 300, impressions: 8000, ctr: 0.037, position: 6 },
    { query: 'noise', clicks: 2, impressions: 40, ctr: 0.05, position: 30 },
    { query: 'stable', clicks: 200, impressions: 6000, ctr: 0.033, position: 9 },
  ];
  const current: QuerySnapshotRecord[] = [
    { query: 'improving', clicks: 260, impressions: 5200, ctr: 0.05, position: 7 },
    { query: 'declining', clicks: 90, impressions: 7800, ctr: 0.011, position: 15 },
    { query: 'noise', clicks: 8, impressions: 45, ctr: 0.17, position: 12 },
    { query: 'stable', clicks: 205, impressions: 6050, ctr: 0.034, position: 8.9 },
  ];

  it('reports improvement when position falls', () => {
    const wins = findWins(current, previous);
    expect(wins.map((item) => item.label)).toContain('improving');
    expect(wins.find((item) => item.label === 'improving')?.detail).toMatch(/moved up/);
  });

  it('reports decline when position rises', () => {
    const losses = findLosses(current, previous);
    expect(losses.map((item) => item.label)).toContain('declining');
    expect(losses.find((item) => item.label === 'declining')?.detail).toMatch(/dropped/);
  });

  it('ignores low-volume noise that would otherwise dominate the report', () => {
    const wins = findWins(current, previous);
    const losses = findLosses(current, previous);
    // "noise" swung 300% on 45 impressions — not a story.
    expect([...wins, ...losses].map((item) => item.label)).not.toContain('noise');
  });

  it('ignores movement below the significance thresholds', () => {
    const wins = findWins(current, previous);
    expect(wins.map((item) => item.label)).not.toContain('stable');
  });

  it('only compares queries present in both periods', () => {
    const comparisons = compareQueries(current, [previous[0]!]);
    expect(comparisons.length).toBe(1);
    expect(comparisons[0]?.query).toBe('improving');
  });
});

describe('ledger lifecycle', () => {
  it('marks first-seen items as new', () => {
    const update = reconcileLedger(
      { items: {} },
      [{ id: 'issue-1', kind: 'technical-issue', priority: 'high', title: 'Broken links' }],
      NOW,
    );
    expect(update.newIds).toEqual(['issue-1']);
    expect(resolveState('issue-1', update.ledger, NOW)).toBe('unchanged');
  });

  it('marks disappeared items as resolved', () => {
    const first = reconcileLedger(
      { items: {} },
      [{ id: 'issue-1', kind: 'technical-issue', priority: 'high', title: 'Broken links' }],
      NOW,
    );
    const second = reconcileLedger(first.ledger, [], LATER);
    expect(second.resolved.map((item) => item.id)).toEqual(['issue-1']);
    expect(resolveState('issue-1', second.ledger, LATER)).toBe('resolved');
  });

  it('restarts the clock when a resolved item regresses', () => {
    const first = reconcileLedger(
      { items: {} },
      [{ id: 'issue-1', kind: 'technical-issue', priority: 'high', title: 'x' }],
      NOW,
    );
    const resolved = reconcileLedger(first.ledger, [], LATER);
    const regressed = reconcileLedger(
      resolved.ledger,
      [{ id: 'issue-1', kind: 'technical-issue', priority: 'high', title: 'x' }],
      '2025-03-24T08:00:00.000Z',
    );
    // A regression should not inherit a months-old firstSeen and be instantly
    // reported as overdue.
    expect(regressed.ledger.items['issue-1']?.firstSeen).toBe('2025-03-24T08:00:00.000Z');
    expect(regressed.ledger.items['issue-1']?.status).toBe('open');
  });

  it('flags an item overdue once its priority window elapses', () => {
    const item = {
      id: 'issue-1',
      kind: 'technical-issue' as const,
      firstSeen: '2025-01-01T00:00:00.000Z',
      lastSeen: NOW,
      status: 'open' as const,
      priority: 'high',
    };
    expect(isOverdue(item, NOW)).toBe(true);
    expect(ageInDays(item, NOW)).toBeGreaterThan(14);

    const fresh = { ...item, firstSeen: '2025-03-09T00:00:00.000Z' };
    expect(isOverdue(fresh, NOW)).toBe(false);
  });

  it('applies a longer window to low-priority items', () => {
    const base = {
      id: 'x',
      kind: 'opportunity' as const,
      firstSeen: '2025-02-15T00:00:00.000Z',
      lastSeen: NOW,
      status: 'open' as const,
    };
    expect(isOverdue({ ...base, priority: 'critical' }, NOW)).toBe(true);
    expect(isOverdue({ ...base, priority: 'low' }, NOW)).toBe(false);
  });
});

describe('state store', () => {
  let dir: string;
  let store: StateStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'seo-state-'));
    store = new StateStore(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('round-trips a workspace', async () => {
    await store.upsertSite({ id: 'example', name: 'Example', url: 'https://example.com' });
    const state = await store.loadWorkspace();
    expect(state?.workspace.sites[0]?.id).toBe('example');
    expect(state?.activeSiteId).toBe('example');
  });

  it('resolves the active site, and errors helpfully when ambiguous', async () => {
    await store.upsertSite({ id: 'a', name: 'A', url: 'https://a.com' });
    await store.upsertSite({ id: 'b', name: 'B', url: 'https://b.com' });

    const resolved = await store.resolveSite();
    expect(resolved.site.id).toBe('b');

    const byId = await store.resolveSite('a');
    expect(byId.site.id).toBe('a');

    await expect(store.resolveSite('missing')).rejects.toThrow(/no site with id "missing"/i);
  });

  it('guides the user to onboarding when no workspace exists', async () => {
    // The remediation lives in its own field rather than being crammed into
    // the message, so the CLI can render it as a distinct "Fix:" line.
    const error = await store.requireWorkspace().catch((caught: unknown) => caught);
    expect(isSeoError(error)).toBe(true);
    expect((error as SeoError).code).toBe('NOT_CONNECTED');
    // Must point at setup, not connect. Sending a first-time user to
    // /seo-connect dead-ends them: it needs Composio, which they have not
    // connected yet and which nothing has told them how to connect.
    expect((error as SeoError).remediation).toMatch(/setup/);
    expect((error as SeoError).remediation).toMatch(/Composio/);
  });

  it('lists the available sites when the target is ambiguous', async () => {
    await store.upsertSite({ id: 'a', name: 'A', url: 'https://a.com' }, false);
    await store.upsertSite({ id: 'b', name: 'B', url: 'https://b.com' }, false);
    await store.saveWorkspace({
      ...(await store.requireWorkspace()),
      activeSiteId: undefined,
    });

    const error = await store.resolveSite().catch((caught: unknown) => caught);
    expect((error as SeoError).code).toBe('PROPERTY_AMBIGUOUS');
    expect((error as SeoError).remediation).toContain('a');
    expect((error as SeoError).remediation).toContain('b');
  });

  it('stores snapshots in chronological order', async () => {
    const base: Omit<Snapshot, 'id' | 'window'> = {
      siteId: 'example',
      mode: 'weekly',
      capturedAt: NOW,
      totals: { clicks: 100, impressions: 1000, ctr: 0.1, position: 10 },
      health: {
        score: 70,
        previousScore: null,
        delta: null,
        grade: 'good',
        categories: [],
        methodology: '',
        computedAt: NOW,
      },
      queries: [],
      pages: [],
      opportunityIds: [],
      technicalIssueIds: [],
      openTicketIds: [],
    };

    for (const start of ['2025-02-24', '2025-03-03', '2025-02-17']) {
      await store.saveSnapshot({
        ...base,
        id: `${start}_end`,
        window: { current: { start, end: start }, previous: { start, end: start }, label: '' },
      });
    }

    const ids = await store.listSnapshotIds('example');
    expect(ids).toEqual(['2025-02-17_end', '2025-02-24_end', '2025-03-03_end']);

    const latest = await store.latestSnapshot('example');
    expect(latest?.id).toBe('2025-03-03_end');

    const recent = await store.recentSnapshots('example', 2);
    expect(recent.map((snapshot) => snapshot.id)).toEqual(['2025-02-24_end', '2025-03-03_end']);
  });

  it('round-trips the calendar and ledger', async () => {
    const calendar = buildCalendar();
    await store.saveCalendar('example', calendar);
    const loaded = await store.loadCalendar('example');
    expect(loaded.length).toBe(calendar.length);
    expect(loaded[0]?.id).toBe(calendar[0]?.id);

    await store.saveLedger('example', {
      items: {
        x: { id: 'x', kind: 'opportunity', firstSeen: NOW, lastSeen: NOW, status: 'open' },
      },
    });
    const ledger = await store.loadLedger('example');
    expect(ledger.items.x?.status).toBe('open');
  });

  it('returns empty state rather than throwing for a fresh site', async () => {
    expect(await store.loadCalendar('never-seen')).toEqual([]);
    expect(await store.loadLedger('never-seen')).toEqual({ items: {} });
    expect(await store.listSnapshotIds('never-seen')).toEqual([]);
    expect(await store.latestSnapshot('never-seen')).toBeNull();
  });
});

describe('calendar retirement reason accuracy', () => {
  it('retires an UPDATE entry with the improvement as the reason, not "data vanished"', () => {
    const seeded: CalendarEntry = {
      id: 'cal_update_test',
      topic: 'Best Running Shoes',
      primaryKeyword: 'best running shoes',
      supportingKeywords: [],
      intent: 'commercial',
      existingUrl: '/blog/best-running-shoes',
      action: 'UPDATE',
      priority: 'high',
      priorityScore: 88,
      reason: 'On page 2.',
      suggestedTitle: 'Best Running Shoes',
      targetAudience: 'Runners',
      recommendedDate: '2025-03-12',
      internalLinkTargets: [],
      status: 'IDEA',
      createdAt: NOW,
      updatedAt: NOW,
      history: [],
      baseline: { capturedAt: NOW, impressions: 38421, clicks: 1102, position: 12.4 },
    };

    const base = buildFixtureDataset();
    const improvedIndex = buildInsightIndex({
      ...base,
      search: {
        ...base.search,
        queries: base.search.queries.map((query) =>
          query.query === 'best running shoes' ? { ...query, position: 7.5 } : query,
        ),
      },
    });

    const calendar = reconcileCalendar({
      index: improvedIndex,
      clusters: buildClusters({ index: improvedIndex, minImpressions: 20 }),
      // The opportunity is gone from the page-2 set precisely because it improved.
      opportunities: [],
      existing: [seeded],
      periodDays: 7,
      now: LATER,
    });

    const after = calendar.find((entry) => entry.id === 'cal_update_test');
    expect(after?.status).toBe('MONITORING');
    const reason = after?.history.at(-1)?.reason ?? '';
    expect(reason).toMatch(/position 7\.5/);
    // It must credit the improvement, not claim the data disappeared.
    expect(reason).not.toMatch(/no longer appears|below the threshold/i);
    expect(reason).toMatch(/12\.4/);
  });
});
