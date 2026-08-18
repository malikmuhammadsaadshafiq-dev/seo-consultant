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

import type {
  CalendarAction,
  CalendarEntry,
  CalendarHistoryItem,
  CalendarStatus,
  ContentBrief,
  Opportunity,
  Priority,
  SearchIntent,
  TopicCluster,
} from '../core/types.js';
import { addDays, formatDate, parseDate } from '../core/dates.js';
import { slugify } from '../core/util.js';
import { formatCompact, round, sortByDesc, stableId, take, titleCase } from '../core/util.js';
import { classifyIntent, type InsightIndex } from '../data/insights.js';
import { assessPriority, inferEffort, priorityRank } from '../scoring/prioritization.js';

/** Statuses a human owns. Automation never changes these. */
const HUMAN_OWNED: readonly CalendarStatus[] = ['IN_PROGRESS', 'PUBLISHED', 'COMPLETED'];

/** A keyword reaching this position no longer justifies new content. */
const RESOLVED_POSITION = 10;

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

// ---------------------------------------------------------------------------
// Proposal - what the current data suggests, before reconciliation
// ---------------------------------------------------------------------------

interface Proposal {
  readonly id: string;
  readonly topic: string;
  readonly primaryKeyword: string;
  readonly supportingKeywords: string[];
  readonly intent: SearchIntent;
  readonly existingUrl?: string;
  readonly action: CalendarAction;
  readonly priority: Priority;
  readonly priorityScore: number;
  readonly reason: string;
  readonly suggestedTitle: string;
  readonly targetAudience: string;
  readonly internalLinkTargets: string[];
  readonly commercialTarget?: string;
  readonly brief?: ContentBrief;
  readonly baseline: { impressions: number; clicks: number; position: number };
}

/**
 * Turn cluster gaps into CREATE proposals.
 *
 * A gap is a sub-topic with demand that no page owns. This is the one case
 * where new content is genuinely the right answer rather than an edit.
 */
function proposeFromGaps(options: CalendarBuildOptions): Proposal[] {
  const { clusters, index, periodDays } = options;
  const proposals: Proposal[] = [];

  for (const cluster of clusters) {
    for (const gap of cluster.gaps) {
      const primaryKeyword = gap.queries[0] ?? gap.topic;
      const intent = classifyIntent(primaryKeyword);
      const monthlyImpressions = Math.round(
        gap.impressions * (periodDays > 0 ? 30 / periodDays : 1),
      );

      const assessment = assessPriority({
        impressions: gap.impressions,
        position: gap.bestPosition > 0 && Number.isFinite(gap.bestPosition) ? gap.bestPosition : 50,
        targetPosition: 8,
        intent,
        estimatedMonthlyClicks: Math.round(monthlyImpressions * 0.04),
        effort: inferEffort('new-content'),
      });

      const commercialTarget = pickCommercialTarget(index);
      proposals.push({
        id: stableId('cal', 'create', primaryKeyword),
        topic: gap.topic,
        primaryKeyword,
        supportingKeywords: gap.queries.slice(1, 8),
        intent,
        action: 'CREATE',
        priority: assessment.priority,
        priorityScore: assessment.score,
        reason: `${formatCompact(gap.impressions)} impressions in this period with no page that owns the topic. ${gap.reason}`,
        suggestedTitle: titleCase(primaryKeyword),
        targetAudience: describeAudience(intent, cluster.pillar),
        internalLinkTargets: [cluster.pillarUrl, commercialTarget].filter(
          (url): url is string => typeof url === 'string',
        ),
        commercialTarget,
        brief: buildContentBrief({
          primaryKeyword,
          supporting: gap.queries.slice(1, 8),
          intent,
          pillar: cluster.pillar,
          pillarUrl: cluster.pillarUrl,
          commercialTarget,
        }),
        baseline: {
          impressions: gap.impressions,
          clicks: 0,
          position: Number.isFinite(gap.bestPosition) ? gap.bestPosition : 0,
        },
      });
    }
  }

  return proposals;
}

/**
 * Turn page-2 and CTR opportunities into UPDATE proposals.
 *
 * This is the rule the brief calls out explicitly: when a page already ranks
 * for a keyword, the answer is to improve that page - never to publish a
 * second article competing with it.
 */
function proposeFromOpportunities(options: CalendarBuildOptions): Proposal[] {
  const { opportunities, index } = options;
  const proposals: Proposal[] = [];

  for (const opportunity of opportunities) {
    if (opportunity.kind !== 'page-two-keyword' && opportunity.kind !== 'ctr-gap') continue;
    if (!opportunity.url || !opportunity.query) continue;

    const page = index.pagesByPath.get(opportunity.url);
    const intent = classifyIntent(opportunity.query);
    const supporting =
      opportunity.action.type === 'page-optimization'
        ? opportunity.action.optimization.targetQueries.slice(1, 8)
        : [];

    proposals.push({
      id: stableId('cal', 'update', opportunity.url, opportunity.query),
      topic: titleCase(opportunity.query),
      primaryKeyword: opportunity.query,
      supportingKeywords: [...supporting],
      intent,
      existingUrl: opportunity.url,
      action: 'UPDATE',
      priority: opportunity.priority.priority,
      priorityScore: opportunity.priority.score,
      reason: opportunity.summary,
      suggestedTitle:
        opportunity.action.type === 'page-optimization'
          ? opportunity.action.optimization.suggestedTitle
          : titleCase(opportunity.query),
      targetAudience: describeAudience(intent, opportunity.query),
      internalLinkTargets:
        opportunity.action.type === 'page-optimization'
          ? opportunity.action.optimization.internalLinksToAdd.map((link) => link.targetUrl)
          : [],
      commercialTarget: pickCommercialTarget(index),
      baseline: {
        impressions: page?.impressions ?? 0,
        clicks: page?.clicks ?? 0,
        position: page?.position ?? 0,
      },
    });
  }

  return proposals;
}

/** Turn cannibalization conflicts into MERGE proposals. */
function proposeFromCannibalization(options: CalendarBuildOptions): Proposal[] {
  const proposals: Proposal[] = [];

  for (const cluster of options.clusters) {
    for (const signal of cluster.cannibalization) {
      const primary = signal.urls[0];
      if (!primary) continue;
      const intent = classifyIntent(signal.query);
      const assessment = assessPriority({
        impressions: signal.urls.reduce((acc, url) => acc + url.impressions, 0),
        position: primary.position,
        targetPosition: 5,
        intent,
        severity: signal.severity,
        effort: inferEffort('content-edit'),
      });

      proposals.push({
        id: stableId('cal', 'merge', signal.query),
        topic: `Consolidate "${signal.query}"`,
        primaryKeyword: signal.query,
        supportingKeywords: [],
        intent,
        existingUrl: primary.url,
        action: 'MERGE',
        priority: assessment.priority,
        priorityScore: assessment.score,
        reason: `${signal.urls.length} URLs compete for this query, splitting its signals. ${signal.recommendation}`,
        suggestedTitle: titleCase(signal.query),
        targetAudience: describeAudience(intent, signal.query),
        internalLinkTargets: signal.urls.slice(1).map((url) => url.url),
        baseline: {
          impressions: signal.urls.reduce((acc, url) => acc + url.impressions, 0),
          clicks: signal.urls.reduce((acc, url) => acc + url.clicks, 0),
          position: primary.position,
        },
      });
    }
  }

  return proposals;
}

// ---------------------------------------------------------------------------
// Reconciliation
// ---------------------------------------------------------------------------

/**
 * Merge fresh proposals into the existing calendar.
 *
 * This is the heart of the module. Ordering matters: existing entries are
 * processed first so that their identity, creation date and human-set status
 * survive; only then are genuinely new proposals appended.
 */
export function reconcileCalendar(options: CalendarBuildOptions): CalendarEntry[] {
  const now = options.now ?? new Date().toISOString();
  const proposals = [
    ...proposeFromGaps(options),
    ...proposeFromOpportunities(options),
    ...proposeFromCannibalization(options),
  ];

  const proposalsById = new Map(proposals.map((proposal) => [proposal.id, proposal]));
  const result: CalendarEntry[] = [];
  const seen = new Set<string>();

  // --- Existing entries ---------------------------------------------------
  for (const entry of options.existing) {
    seen.add(entry.id);
    const proposal = proposalsById.get(entry.id);
    result.push(reconcileEntry(entry, proposal, options, now));
  }

  // --- New proposals ------------------------------------------------------
  const fresh = proposals.filter((proposal) => !seen.has(proposal.id));
  for (const proposal of fresh) {
    result.push(createEntry(proposal, now));
  }

  return scheduleDates(result, options, now);
}

/** Update one existing entry against the current week's data. */
function reconcileEntry(
  entry: CalendarEntry,
  proposal: Proposal | undefined,
  options: CalendarBuildOptions,
  now: string,
): CalendarEntry {
  const history: CalendarHistoryItem[] = [...entry.history];
  const current = measureCurrent(entry, options.index);

  // --- Human-owned statuses: measure, never override ----------------------
  if (HUMAN_OWNED.includes(entry.status)) {
    const performanceAfter =
      entry.baseline && current
        ? {
            measuredAt: now,
            impressions: current.impressions,
            clicks: current.clicks,
            position: current.position,
            clicksDelta: round(current.clicks - entry.baseline.clicks, 1),
            positionDelta: round(entry.baseline.position - current.position, 2),
          }
        : entry.performanceAfter;

    if (performanceAfter && entry.status === 'PUBLISHED' && performanceAfter.clicksDelta > 0) {
      history.push({
        at: now,
        change: 'performance-measured',
        reason: `+${formatCompact(performanceAfter.clicksDelta)} clicks since publication; position moved ${performanceAfter.positionDelta >= 0 ? 'up' : 'down'} ${Math.abs(performanceAfter.positionDelta)}.`,
      });
    }
    return { ...entry, updatedAt: now, performanceAfter, history };
  }

  // --- Opportunity resolved by improved ranking ---------------------------
  //
  // Applies to any queued action, not just CREATE. When a keyword reaches page
  // one the work is done, and the entry must retire with *that* as the stated
  // reason. Letting it fall through to the "no longer in the data" branch
  // below would technically remove it from the queue but tell the user the
  // opportunity disappeared - the opposite of what happened.
  if (current && current.position > 0 && current.position <= RESOLVED_POSITION) {
    const improvement = entry.baseline
      ? ` It was at position ${round(entry.baseline.position, 1)} when this was queued.`
      : '';

    if (entry.status !== 'MONITORING') {
      history.push({
        at: now,
        change: 'status',
        from: entry.status,
        to: 'MONITORING',
        reason: `"${entry.primaryKeyword}" now ranks at position ${round(current.position, 1)}, so this is no longer the right investment.${improvement} Moved out of the queue to monitoring.`,
      });
    }
    return {
      ...entry,
      status: 'MONITORING',
      action: 'WAIT',
      priority: 'low',
      reason: `Now ranking at position ${round(current.position, 1)} — monitor rather than act. ${formatCompact(current.clicks)} clicks in the current period.`,
      updatedAt: now,
      history,
    };
  }

  // --- Still a live opportunity -------------------------------------------
  if (proposal) {
    const priorityChanged = proposal.priority !== entry.priority;
    if (priorityChanged) {
      history.push({
        at: now,
        change: 'priority',
        from: entry.priority,
        to: proposal.priority,
        reason: proposal.reason,
      });
    }
    return {
      ...entry,
      topic: proposal.topic,
      supportingKeywords: proposal.supportingKeywords,
      existingUrl: proposal.existingUrl ?? entry.existingUrl,
      action: proposal.action,
      priority: proposal.priority,
      priorityScore: proposal.priorityScore,
      reason: proposal.reason,
      suggestedTitle: proposal.suggestedTitle,
      internalLinkTargets: proposal.internalLinkTargets,
      commercialTarget: proposal.commercialTarget ?? entry.commercialTarget,
      brief: proposal.brief ?? entry.brief,
      status: entry.status === 'DEPRIORITIZED' ? 'IDEA' : entry.status,
      updatedAt: now,
      history,
    };
  }

  // --- No longer proposed -------------------------------------------------
  if (entry.status !== 'DEPRIORITIZED' && entry.status !== 'MONITORING') {
    history.push({
      at: now,
      change: 'status',
      from: entry.status,
      to: 'DEPRIORITIZED',
      reason:
        'This opportunity no longer appears in the current data — the impressions behind it fell below the threshold, or the query stopped appearing.',
    });
    return {
      ...entry,
      status: 'DEPRIORITIZED',
      action: 'DEPRIORITIZE',
      priority: 'low',
      reason: 'No longer supported by current Search Console data.',
      updatedAt: now,
      history,
    };
  }

  return { ...entry, updatedAt: now, history };
}

function createEntry(proposal: Proposal, now: string): CalendarEntry {
  return {
    id: proposal.id,
    topic: proposal.topic,
    primaryKeyword: proposal.primaryKeyword,
    supportingKeywords: proposal.supportingKeywords,
    intent: proposal.intent,
    existingUrl: proposal.existingUrl,
    action: proposal.action,
    priority: proposal.priority,
    priorityScore: proposal.priorityScore,
    reason: proposal.reason,
    suggestedTitle: proposal.suggestedTitle,
    targetAudience: proposal.targetAudience,
    recommendedDate: formatDate(new Date(now)),
    internalLinkTargets: proposal.internalLinkTargets,
    commercialTarget: proposal.commercialTarget,
    status: 'IDEA',
    createdAt: now,
    updatedAt: now,
    brief: proposal.brief,
    baseline: {
      capturedAt: now,
      impressions: proposal.baseline.impressions,
      clicks: proposal.baseline.clicks,
      position: proposal.baseline.position,
    },
    history: [
      {
        at: now,
        change: 'created',
        to: 'IDEA',
        reason: proposal.reason,
      },
    ],
  };
}

/** Current metrics for an entry's keyword, used to detect resolution. */
function measureCurrent(
  entry: CalendarEntry,
  index: InsightIndex,
): { impressions: number; clicks: number; position: number } | undefined {
  const query = index.queriesByText.get(entry.primaryKeyword);
  if (query) {
    return { impressions: query.impressions, clicks: query.clicks, position: query.position };
  }
  if (entry.existingUrl) {
    const page = index.pagesByPath.get(entry.existingUrl);
    if (page)
      return { impressions: page.impressions, clicks: page.clicks, position: page.position };
  }
  return undefined;
}

/**
 * Assign recommended dates by priority order.
 *
 * Only actionable, not-yet-started entries get dates - dating a deprioritized
 * item would imply it is scheduled. Entries are spaced at the configured
 * cadence so the calendar describes a realistic publishing plan rather than
 * forty items all due tomorrow.
 */
function scheduleDates(
  entries: readonly CalendarEntry[],
  options: CalendarBuildOptions,
  now: string,
): CalendarEntry[] {
  const perWeek = Math.max(1, options.itemsPerWeek ?? 2);
  const schedulable = sortByDesc(
    entries.filter(
      (entry) =>
        (entry.status === 'IDEA' ||
          entry.status === 'PLANNED' ||
          entry.status === 'UPDATE_REQUIRED') &&
        entry.action !== 'DEPRIORITIZE' &&
        entry.action !== 'WAIT',
    ),
    (entry) => -priorityRank(entry.priority) * 1000 + entry.priorityScore,
  );

  const start = parseDate(formatDate(new Date(now)));
  const dates = new Map<string, string>();
  schedulable.forEach((entry, position) => {
    const weekOffset = Math.floor(position / perWeek);
    // Space items within a week so two items due the same day is rare.
    const dayOffset = (position % perWeek) * Math.floor(7 / perWeek);
    dates.set(entry.id, formatDate(addDays(start, weekOffset * 7 + dayOffset + 1)));
  });

  return entries.map((entry) => {
    const date = dates.get(entry.id);
    return date ? { ...entry, recommendedDate: date } : entry;
  });
}

// ---------------------------------------------------------------------------
// Content briefs
// ---------------------------------------------------------------------------

export function buildContentBrief(input: {
  primaryKeyword: string;
  supporting: readonly string[];
  intent: SearchIntent;
  pillar?: string;
  pillarUrl?: string;
  commercialTarget?: string;
}): ContentBrief {
  const { primaryKeyword, supporting, intent } = input;

  const outline = [
    {
      heading: titleCase(primaryKeyword),
      intent: 'Answer the query directly in the first 100 words.',
      talkingPoints: [
        `State the direct answer to "${primaryKeyword}" before any preamble.`,
        'Establish credibility with a concrete data point or first-hand detail.',
      ],
    },
    ...supporting.slice(0, 4).map((keyword) => ({
      heading: titleCase(keyword),
      intent: `Serve the related query "${keyword}", which has its own measured demand.`,
      talkingPoints: [
        `Cover "${keyword}" thoroughly enough to stand as the best answer on the page.`,
        'Include a specific example, comparison, or number rather than generalities.',
      ],
    })),
    {
      heading: intent === 'informational' ? 'Common Questions' : 'How to Choose',
      intent: 'Capture long-tail variants and satisfy remaining intent.',
      talkingPoints: [
        'Answer the follow-up questions a reader would have after the main body.',
        'Keep answers short and directly quotable.',
      ],
    },
  ];

  return {
    workingTitle: titleCase(primaryKeyword),
    primaryKeyword,
    supportingKeywords: [...supporting],
    intent,
    targetAudience: describeAudience(intent, input.pillar ?? primaryKeyword),
    suggestedUrl: `/${slugify(primaryKeyword)}`,
    outline,
    internalLinkTargets: [input.pillarUrl, input.commercialTarget].filter(
      (url): url is string => typeof url === 'string',
    ),
    commercialTarget: input.commercialTarget,
    wordCountTarget: intent === 'informational' ? 1_800 : 1_200,
  };
}

function describeAudience(intent: SearchIntent, topic: string): string {
  const subject = topic.toLowerCase();
  switch (intent) {
    case 'transactional':
      return `Buyers actively comparing options for ${subject} and ready to purchase.`;
    case 'commercial':
      return `Researchers evaluating ${subject} who have not yet chosen a provider.`;
    case 'navigational':
      return `People looking for a specific page or brand related to ${subject}.`;
    case 'informational':
      return `People learning about ${subject} who may not know the options available yet.`;
  }
}

/** The highest-value commercial page, used as the default conversion target. */
function pickCommercialTarget(index: InsightIndex): string | undefined {
  const commercial = index.pages.filter((page) => page.role === 'commercial');
  const ranked = sortByDesc(
    commercial,
    (page) => (page.revenue ?? 0) * 100 + (page.conversions ?? 0) * 10 + page.clicks,
  );
  return ranked[0]?.path;
}

// ---------------------------------------------------------------------------
// Queries over the calendar
// ---------------------------------------------------------------------------

/** Entries that are actionable right now, highest priority first. */
export function activeEntries(entries: readonly CalendarEntry[], limit = 10): CalendarEntry[] {
  const active = entries.filter(
    (entry) =>
      entry.status !== 'DEPRIORITIZED' &&
      entry.status !== 'COMPLETED' &&
      entry.status !== 'MONITORING',
  );
  return take(
    sortByDesc(active, (entry) => -priorityRank(entry.priority) * 1000 + entry.priorityScore),
    limit,
  );
}

export function calendarStats(entries: readonly CalendarEntry[]): Record<CalendarStatus, number> {
  const stats: Record<CalendarStatus, number> = {
    IDEA: 0,
    PLANNED: 0,
    IN_PROGRESS: 0,
    PUBLISHED: 0,
    UPDATE_REQUIRED: 0,
    COMPLETED: 0,
    DEPRIORITIZED: 0,
    MONITORING: 0,
  };
  for (const entry of entries) stats[entry.status] += 1;
  return stats;
}
