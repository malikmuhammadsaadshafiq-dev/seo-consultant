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

import type {
  AnalysisResult,
  CalendarEntry,
  ChangeSummary,
  MetricDelta,
  Opportunity,
  PerformanceSummary,
  RunMode,
  SeoDataset,
  Snapshot,
  TechnicalIssue,
} from '../core/types.js';
import { rangeLength } from '../core/dates.js';
import { sortByDesc, sum, take, uniqueBy } from '../core/util.js';
import { buildInsightIndex, type InsightIndex } from '../data/insights.js';
import { has, reconcileCapabilities } from '../integrations/capabilities.js';
import { computeHealthScore } from '../scoring/health.js';
import { comparePriority } from '../scoring/prioritization.js';
import {
  findDecayingPages,
  findLosses,
  findWins,
  overdueToChangeItems,
  reconcileLedger,
  resolveState,
  resolvedIssuesToChangeItems,
  delta,
} from '../state/history.js';
import type { Ledger } from '../state/store.js';
import { analyzeBacklinks } from './backlinks.js';
import { reconcileCalendar } from './calendar.js';
import { buildClusters } from './clusters.js';
import { countOrphanLikePages, findInternalLinkOpportunities } from './internal-links.js';
import { findCtrGaps, findPageTwoOpportunities } from './page-two.js';
import { auditTechnical } from './technical.js';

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

export function runAnalysis(options: RunOptions): RunResult {
  const { dataset, previousSnapshot } = options;
  const now = options.now ?? new Date().toISOString();
  const periodDays = rangeLength(dataset.window.current);
  const index = buildInsightIndex(dataset);
  const minImpressions = options.minImpressions ?? 50;

  // Capabilities were detected before collection, so they describe intent.
  // Downgrade any whose data did not actually arrive, so no surface can claim
  // coverage the run does not have.
  const capabilities = reconcileCapabilities(dataset.capabilities, {
    analytics: dataset.analytics !== undefined,
    crawl: dataset.crawl !== undefined,
    backlinks: dataset.backlinks !== undefined,
    performance: dataset.performance !== undefined,
  });

  // --- Opportunity detection ----------------------------------------------
  const pageTwo = findPageTwoOpportunities({ index, periodDays, minImpressions, now });
  const ctrGaps = findCtrGaps({ index, periodDays, minImpressions, now });

  const clusters = buildClusters({ index, minImpressions: Math.floor(minImpressions / 2) });

  const technicalIssues: TechnicalIssue[] =
    has(capabilities, 'crawler') && dataset.crawl
      ? auditTechnical({
          index,
          pages: dataset.crawl.pages,
          siteClicks: dataset.search.totals.clicks,
          now,
        })
      : [];

  const internalLinks = dataset.crawl
    ? findInternalLinkOpportunities({ index, crawledPages: dataset.crawl.pages })
    : [];

  const backlinks = dataset.backlinks
    ? analyzeBacklinks({
        dataset: dataset.backlinks,
        index,
        siteDomain: dataset.siteUrl,
      })
    : undefined;

  // --- Content calendar ----------------------------------------------------
  const opportunities = [...pageTwo, ...ctrGaps];
  const calendar = reconcileCalendar({
    index,
    clusters,
    opportunities,
    existing: options.existingCalendar,
    periodDays,
    now,
  });

  // --- Health --------------------------------------------------------------
  const health = computeHealthScore({
    index,
    technicalIssues,
    cannibalizationCount: sum(clusters.map((cluster) => cluster.cannibalization.length)),
    contentGapCount: sum(clusters.map((cluster) => cluster.gaps.length)),
    orphanCount: countOrphanLikePages(index),
    previous: previousSnapshot ? categoryScoresFrom(previousSnapshot) : undefined,
    hasCrawl: dataset.crawl !== undefined,
    hasPerformance: dataset.performance !== undefined,
    now,
  });

  // --- Ledger reconciliation ----------------------------------------------
  const observed = [
    ...opportunities.map((opportunity) => ({
      id: opportunity.id,
      kind: 'opportunity' as const,
      priority: opportunity.priority.priority,
      title: opportunity.title,
    })),
    ...technicalIssues.map((issue) => ({
      id: issue.id,
      kind: 'technical-issue' as const,
      priority: issue.severity,
      title: issue.title,
    })),
  ];
  const ledgerUpdate = reconcileLedger(options.ledger, observed, now);

  // Stamp lifecycle state onto each finding now that the ledger is current.
  const statefulOpportunities = opportunities.map((opportunity) =>
    applyState(opportunity, ledgerUpdate.ledger, previousSnapshot, now),
  );
  const statefulIssues = technicalIssues.map((issue) => ({
    ...issue,
    state: resolveState(issue.id, ledgerUpdate.ledger, now),
  }));

  // --- Change summary ------------------------------------------------------
  const changes: ChangeSummary = {
    wins: previousSnapshot ? findWins(toQuerySnapshots(index), previousSnapshot.queries) : [],
    losses: previousSnapshot ? findLosses(toQuerySnapshots(index), previousSnapshot.queries) : [],
    newOpportunities: statefulOpportunities.filter(
      (opportunity) => opportunity.state === 'new' && previousSnapshot !== null,
    ),
    resolvedIssues: resolvedIssuesToChangeItems(ledgerUpdate.resolved),
    overdue: overdueToChangeItems(ledgerUpdate.overdue, now),
  };

  const decay = findDecayingPages(dataset.search, previousSnapshot);
  const allLosses = take(
    uniqueBy([...changes.losses, ...decay], (item) => item.label),
    6,
  );

  // --- Top priorities ------------------------------------------------------
  const topPriorities = selectTopPriorities(statefulOpportunities, statefulIssues);

  const analysis: AnalysisResult = {
    siteId: dataset.siteId,
    siteUrl: dataset.siteUrl,
    mode: options.mode,
    window: dataset.window,
    generatedAt: now,
    health,
    performance: buildPerformanceSummary(dataset),
    opportunities: sortByDesc(statefulOpportunities, (item) => item.priority.score),
    clusters,
    technicalIssues: statefulIssues,
    internalLinks,
    backlinks,
    calendar,
    changes: { ...changes, losses: allLosses },
    topPriorities,
    capabilities,
  };

  return { analysis, calendar, ledger: ledgerUpdate.ledger, index };
}

// ---------------------------------------------------------------------------
// Top-3 selection
// ---------------------------------------------------------------------------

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
export function selectTopPriorities(
  opportunities: readonly Opportunity[],
  issues: readonly TechnicalIssue[],
): Opportunity[] {
  const issueOpportunities: Opportunity[] = issues
    .filter((issue) => issue.severity === 'critical' || issue.severity === 'high')
    .map((issue) => ({
      id: issue.id,
      kind: 'technical-issue' as const,
      title: issue.title,
      summary: issue.impact,
      url: issue.affectedUrls[0],
      priority: {
        priority: issue.severity,
        // Technical issues that endanger live traffic are scored above the
        // opportunity band so they surface first when severity is equal.
        score: issue.severity === 'critical' ? 95 : 78,
        factors: [],
        rationale: issue.impact,
        effort: issue.ticket.estimatedEffort,
      },
      evidence: issue.evidence,
      state: issue.state,
      firstSeen: '',
      lastSeen: '',
      action: { type: 'dev-ticket' as const, ticket: issue.ticket },
    }));

  const combined = [...opportunities, ...issueOpportunities].sort((a, b) =>
    comparePriority(a.priority, b.priority),
  );

  const selected: Opportunity[] = [];
  const usedKinds = new Set<string>();
  const usedUrls = new Set<string>();

  // First pass: one item per kind, and never two fixes for the same URL.
  for (const candidate of combined) {
    if (selected.length >= 3) break;
    if (usedKinds.has(candidate.kind)) continue;
    if (candidate.url && usedUrls.has(candidate.url)) continue;
    selected.push(candidate);
    usedKinds.add(candidate.kind);
    if (candidate.url) usedUrls.add(candidate.url);
  }

  // Second pass: fill remaining slots with the best of what is left.
  for (const candidate of combined) {
    if (selected.length >= 3) break;
    if (selected.some((item) => item.id === candidate.id)) continue;
    selected.push(candidate);
  }

  return selected;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function applyState(
  opportunity: Opportunity,
  ledger: Ledger,
  previous: Snapshot | null,
  now: string,
): Opportunity {
  const item = ledger.items[opportunity.id];
  const priorRecord = opportunity.query
    ? previous?.queries.find((record) => record.query === opportunity.query)
    : undefined;

  const state = resolveState(
    opportunity.id,
    ledger,
    now,
    priorRecord
      ? {
          current: Number(
            opportunity.evidence.find((item2) => item2.label === 'Average position')?.value ?? 0,
          ),
          previous: priorRecord.position,
          // Lower position is better, so higherIsBetter is false.
          higherIsBetter: false,
        }
      : undefined,
  );

  return {
    ...opportunity,
    state,
    firstSeen: item?.firstSeen ?? opportunity.firstSeen,
    lastSeen: now,
  };
}

function buildPerformanceSummary(dataset: SeoDataset): PerformanceSummary {
  const current = dataset.search.totals;
  const previous = dataset.searchPrevious?.totals ?? null;
  const analytics = dataset.analytics?.totals;
  const analyticsPrevious = dataset.analyticsPrevious?.totals;

  const summary: PerformanceSummary = {
    clicks: delta(current.clicks, previous?.clicks ?? null),
    impressions: delta(current.impressions, previous?.impressions ?? null),
    ctr: delta(current.ctr, previous?.ctr ?? null),
    position: delta(current.position, previous?.position ?? null),
    currency: dataset.analytics?.currency,
  };

  if (!analytics) return summary;

  return {
    ...summary,
    sessions: delta(analytics.sessions, analyticsPrevious?.sessions ?? null),
    engagementRate: delta(
      analytics.sessions > 0 ? analytics.engagedSessions / analytics.sessions : 0,
      analyticsPrevious && analyticsPrevious.sessions > 0
        ? analyticsPrevious.engagedSessions / analyticsPrevious.sessions
        : null,
    ),
    conversions: delta(analytics.conversions, analyticsPrevious?.conversions ?? null),
    revenue: delta(analytics.revenue, analyticsPrevious?.revenue ?? null),
  };
}

/** Project the insight index into the snapshot record shape. */
function toQuerySnapshots(index: InsightIndex): Snapshot['queries'] {
  return index.queries.map((query) => ({
    query: query.query,
    clicks: query.clicks,
    impressions: query.impressions,
    ctr: query.ctr,
    position: query.position,
    topPage: query.bestPage,
  }));
}

function categoryScoresFrom(snapshot: Snapshot): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const category of snapshot.health.categories) {
    if (category.measured) scores[category.id] = category.score;
  }
  return scores;
}

/** Build the immutable snapshot for this run. */
export function buildSnapshot(input: {
  dataset: SeoDataset;
  analysis: AnalysisResult;
  index: InsightIndex;
  mode: RunMode;
  /** Cap stored rows so state files stay small over years of weekly runs. */
  maxRows?: number;
}): Snapshot {
  const maxRows = input.maxRows ?? 500;
  const { dataset, analysis, index } = input;

  return {
    id: `${dataset.window.current.start}_${dataset.window.current.end}`,
    siteId: dataset.siteId,
    mode: input.mode,
    capturedAt: analysis.generatedAt,
    window: dataset.window,
    totals: dataset.search.totals,
    analyticsTotals: dataset.analytics?.totals,
    health: analysis.health,
    queries: take(
      sortByDesc(toQuerySnapshots(index), (query) => query.impressions),
      maxRows,
    ),
    pages: take(
      sortByDesc(
        index.pages.map((page) => ({
          page: page.path,
          clicks: page.clicks,
          impressions: page.impressions,
          ctr: page.ctr,
          position: page.position,
          sessions: page.sessions,
          conversions: page.conversions,
          revenue: page.revenue,
        })),
        (page) => page.impressions,
      ),
      maxRows,
    ),
    opportunityIds: analysis.opportunities.map((opportunity) => opportunity.id),
    technicalIssueIds: analysis.technicalIssues.map((issue) => issue.id),
    openTicketIds: analysis.technicalIssues.map((issue) => issue.ticket.id),
  };
}

/** Metric delta for a single named metric, exported for report rendering. */
export function metricDelta(current: number, previous: number | null): MetricDelta {
  return delta(current, previous);
}
