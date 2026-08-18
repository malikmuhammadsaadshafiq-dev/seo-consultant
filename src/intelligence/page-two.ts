/**
 * Skill 1 - Page-2 keyword opportunities and CTR gaps.
 *
 * Positions 11-20 are the highest-leverage real estate in SEO: the site has
 * already proven relevance to Google, and the gap between position 12 and
 * position 8 is typically an on-page edit rather than a new content programme.
 *
 * The second detector here is the CTR gap - queries already ranking well that
 * earn far fewer clicks than their position should produce. Those are pure
 * title-and-description wins with no ranking change required at all, which
 * makes them the cheapest traffic in the report.
 *
 * Every finding carries a `PageOptimization`: the actual title, H1, meta
 * description and content sections to ship. The optimization is a grounded
 * draft built from observed query data; the accompanying skill prompt has
 * Claude refine the copy before it is handed to a writer.
 */

import type {
  Evidence,
  Opportunity,
  PageOptimization,
  QueryPageRecord,
  SearchIntent,
} from '../core/types.js';
import {
  formatCompact,
  formatPercent,
  round,
  sortByDesc,
  stableId,
  take,
  titleCase,
  tokenize,
  truncate,
  uniqueBy,
} from '../core/util.js';
import { pageLabel } from '../core/urls.js';
import {
  estimateClickGain,
  estimateRevenueGain,
  expectedCtr,
  type InsightIndex,
  type PageInsight,
} from '../data/insights.js';
import { assessPriority, inferEffort } from '../scoring/prioritization.js';

export interface PageTwoOptions {
  readonly index: InsightIndex;
  readonly periodDays: number;
  /** Minimum impressions for a query to be worth acting on. */
  readonly minImpressions?: number;
  readonly limit?: number;
  readonly now?: string;
}

/** Positions that define "page two". Deliberately slightly wider than 11-20. */
export const PAGE_TWO_RANGE = { min: 10.5, max: 20.5 } as const;

/** A query earning below this share of its expected CTR is a genuine gap. */
const CTR_GAP_RATIO = 0.6;

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

export function findPageTwoOpportunities(options: PageTwoOptions): Opportunity[] {
  const { index, periodDays } = options;
  const minImpressions = options.minImpressions ?? 50;
  const now = options.now ?? new Date().toISOString();

  const candidates = index.queries.filter(
    (query) =>
      query.position >= PAGE_TWO_RANGE.min &&
      query.position <= PAGE_TWO_RANGE.max &&
      query.impressions >= minImpressions &&
      query.bestPage !== undefined,
  );

  const opportunities = candidates.map((query) => {
    const page = query.bestPage ? index.pagesByPath.get(query.bestPage) : undefined;
    const clickGain = estimateClickGain({
      impressions: query.impressions,
      currentPosition: query.position,
      targetPosition: 6,
      currentClicks: query.clicks,
      periodDays,
    });
    const revenueGain = estimateRevenueGain(clickGain, page, index);

    const priority = assessPriority({
      impressions: query.impressions,
      position: query.position,
      targetPosition: 6,
      intent: query.intent,
      estimatedMonthlyClicks: clickGain,
      estimatedMonthlyRevenue: revenueGain,
      conversionRate: page?.conversionRate,
      effort: inferEffort('content-edit'),
    });

    const evidence: Evidence[] = [
      {
        label: 'Average position',
        value: round(query.position, 1),
        source: 'gsc',
        confidence: 'observed',
      },
      {
        label: 'Impressions',
        value: formatCompact(query.impressions),
        source: 'gsc',
        confidence: 'observed',
      },
      {
        label: 'Clicks',
        value: formatCompact(query.clicks),
        source: 'gsc',
        confidence: 'observed',
      },
      { label: 'CTR', value: formatPercent(query.ctr), source: 'gsc', confidence: 'derived' },
      {
        label: 'Modeled monthly clicks if it reaches position 6',
        value: `+${formatCompact(clickGain)}`,
        source: 'derived',
        confidence: 'modeled',
      },
    ];
    if (page?.sessions !== undefined) {
      evidence.push({
        label: 'Organic sessions on this page',
        value: formatCompact(page.sessions),
        source: 'ga4',
        confidence: 'observed',
      });
    }
    if (revenueGain !== undefined) {
      evidence.push({
        label: 'Modeled monthly revenue',
        value: `${formatCompact(revenueGain)} ${index.currency}`,
        source: 'derived',
        confidence: 'modeled',
      });
    }

    return {
      id: stableId('p2', query.bestPage, query.query),
      kind: 'page-two-keyword' as const,
      title: `"${query.query}" is on page 2 at position ${round(query.position, 1)}`,
      summary: `${formatCompact(query.impressions)} impressions are already reaching this page. Moving from position ${round(query.position, 1)} to page 1 is modeled at +${formatCompact(clickGain)} clicks/month.`,
      url: query.bestPage,
      query: query.query,
      priority,
      evidence,
      state: 'new' as const,
      firstSeen: now,
      lastSeen: now,
      action: {
        type: 'page-optimization' as const,
        optimization: buildPageOptimization({
          page,
          path: query.bestPage ?? '/',
          primaryQuery: query.query,
          intent: query.intent,
          relatedQueries: query.pages,
          index,
        }),
      },
    };
  });

  return take(
    sortByDesc(opportunities, (opportunity) => opportunity.priority.score),
    options.limit ?? 25,
  );
}

/**
 * Queries that rank respectably but under-earn clicks.
 *
 * Restricted to positions 1-15: below that, "expected CTR" is so small that
 * the ratio becomes noise, and the real problem is ranking, not the snippet.
 */
export function findCtrGaps(options: PageTwoOptions): Opportunity[] {
  const { index, periodDays } = options;
  const minImpressions = Math.max(options.minImpressions ?? 50, 100);
  const now = options.now ?? new Date().toISOString();

  const gaps = index.queries.filter((query) => {
    if (query.impressions < minImpressions || query.position > 15 || query.position < 1)
      return false;
    const expected = expectedCtr(query.position);
    return expected > 0 && query.ctr < expected * CTR_GAP_RATIO;
  });

  const opportunities = gaps.map((query) => {
    const page = query.bestPage ? index.pagesByPath.get(query.bestPage) : undefined;
    const expected = expectedCtr(query.position);
    const missedClicks = Math.max(0, Math.round(query.impressions * expected - query.clicks));
    const monthlyScale = periodDays > 0 ? 30 / periodDays : 1;
    const clickGain = Math.round(missedClicks * monthlyScale);
    const revenueGain = estimateRevenueGain(clickGain, page, index);

    const priority = assessPriority({
      impressions: query.impressions,
      position: query.position,
      targetPosition: query.position,
      intent: query.intent,
      estimatedMonthlyClicks: clickGain,
      estimatedMonthlyRevenue: revenueGain,
      conversionRate: page?.conversionRate,
      // A title and meta description rewrite is close to free.
      effort: inferEffort('metadata'),
    });

    return {
      id: stableId('ctr', query.bestPage, query.query),
      kind: 'ctr-gap' as const,
      title: `"${query.query}" ranks ${round(query.position, 1)} but earns only ${formatPercent(query.ctr)} CTR`,
      summary: `At position ${round(query.position, 1)} this query should earn about ${formatPercent(expected)}. Closing the gap is worth roughly +${formatCompact(clickGain)} clicks/month with no ranking change — only the title and description need to improve.`,
      url: query.bestPage,
      query: query.query,
      priority,
      evidence: [
        {
          label: 'Average position',
          value: round(query.position, 1),
          source: 'gsc',
          confidence: 'observed',
        },
        {
          label: 'Actual CTR',
          value: formatPercent(query.ctr),
          source: 'gsc',
          confidence: 'observed',
        },
        {
          label: 'Expected CTR at this position',
          value: formatPercent(expected),
          source: 'derived',
          confidence: 'modeled',
        },
        {
          label: 'Impressions',
          value: formatCompact(query.impressions),
          source: 'gsc',
          confidence: 'observed',
        },
        {
          label: 'Modeled monthly clicks recovered',
          value: `+${formatCompact(clickGain)}`,
          source: 'derived',
          confidence: 'modeled',
        },
      ] satisfies Evidence[],
      state: 'new' as const,
      firstSeen: now,
      lastSeen: now,
      action: {
        type: 'page-optimization' as const,
        optimization: buildPageOptimization({
          page,
          path: query.bestPage ?? '/',
          primaryQuery: query.query,
          intent: query.intent,
          relatedQueries: query.pages,
          index,
          ctrFocused: true,
        }),
      },
    };
  });

  return take(
    sortByDesc(opportunities, (opportunity) => opportunity.priority.score),
    options.limit ?? 15,
  );
}

// ---------------------------------------------------------------------------
// Deliverable construction
// ---------------------------------------------------------------------------

interface OptimizationInput {
  readonly page?: PageInsight;
  readonly path: string;
  readonly primaryQuery: string;
  readonly intent: SearchIntent;
  readonly relatedQueries: readonly QueryPageRecord[];
  readonly index: InsightIndex;
  readonly ctrFocused?: boolean;
}

/**
 * Build the shippable on-page fix.
 *
 * Everything here is grounded in observed data: the supporting keywords are
 * real queries the page already ranks for, and the content gaps are queries
 * with impressions that the page's existing headings do not address. The
 * wording is a strong draft rather than final copy - the skill prompt has
 * Claude sharpen it, which is the right split between deterministic analysis
 * and language work.
 */
export function buildPageOptimization(input: OptimizationInput): PageOptimization {
  const { page, primaryQuery, intent, index } = input;
  const siblingQueries = page?.topQueries ?? input.relatedQueries;

  const supporting = take(
    uniqueBy(
      sortByDesc(
        siblingQueries.filter((record) => record.query !== primaryQuery),
        (record) => record.impressions,
      ),
      (record) => record.query,
    ),
    8,
  );

  const existingHeadings = new Set(
    [...(page?.h1 ? [page.h1] : [])].flatMap((heading) => tokenize(heading)),
  );

  // Queries whose terms do not appear in the page's H1 are candidate gaps.
  const contentGaps = supporting
    .filter((record) => {
      const tokens = tokenize(record.query);
      return tokens.length > 0 && !tokens.every((token) => existingHeadings.has(token));
    })
    .slice(0, 5)
    .map(
      (record) =>
        `"${record.query}" — ${formatCompact(record.impressions)} impressions, position ${round(record.position, 1)}, not addressed by the current heading structure`,
    );

  const headingsToAdd = supporting
    .slice(0, 4)
    .map((record) => titleCase(record.query))
    .filter((heading) => heading.toLowerCase() !== primaryQuery.toLowerCase());

  const internalLinksToAdd = suggestCommercialLinks(input.path, index);

  return {
    url: input.path,
    currentTitle: page?.title,
    suggestedTitle: draftTitle(primaryQuery, intent, page?.title),
    currentH1: page?.h1,
    suggestedH1: titleCase(primaryQuery),
    suggestedMetaDescription: draftMetaDescription(primaryQuery, intent, supporting),
    headingsToAdd,
    contentGaps,
    internalLinksToAdd,
    ctaRecommendation: draftCta(intent, internalLinksToAdd[0]?.targetUrl),
    targetQueries: [primaryQuery, ...supporting.slice(0, 5).map((record) => record.query)],
  };
}

/**
 * Draft a title tag.
 *
 * Front-loads the exact query (position in the tag measurably affects CTR),
 * adds an intent-appropriate modifier, and stays inside the ~60 character
 * budget Google renders before truncating.
 */
export function draftTitle(query: string, intent: SearchIntent, currentTitle?: string): string {
  const base = titleCase(query);
  // A query that already names a year must not get a second, different one
  // appended - "Best Running Shoes 2025: Tested & Compared (2026)" is exactly
  // the kind of detail that makes generated copy obviously generated.
  const hasYear = /\b(19|20)\d{2}\b/.test(query);
  const modifier = hasYear ? intentSuffixWithoutYear(intent) : titleModifier(intent);
  const candidate = `${base}${modifier}`;

  if (candidate.length <= 60) return candidate;
  if (base.length <= 60) return base;
  // Preserve the existing title if it is already tight and contains the query.
  if (
    currentTitle &&
    currentTitle.length <= 60 &&
    currentTitle.toLowerCase().includes(query.toLowerCase())
  ) {
    return currentTitle;
  }
  return truncate(base, 60);
}

function titleModifier(intent: SearchIntent): string {
  const year = new Date().getUTCFullYear();
  switch (intent) {
    case 'commercial':
      return `: Tested & Compared (${year})`;
    case 'transactional':
      return ': Prices, Options & Where to Buy';
    case 'informational':
      return ': A Practical Guide';
    case 'navigational':
      return '';
  }
}

/** Modifier for queries that already carry their own year. */
function intentSuffixWithoutYear(intent: SearchIntent): string {
  switch (intent) {
    case 'commercial':
      return ': Tested & Compared';
    case 'transactional':
      return ': Prices & Where to Buy';
    case 'informational':
      return ': A Practical Guide';
    case 'navigational':
      return '';
  }
}

/** Draft a meta description inside the ~155 character render budget. */
export function draftMetaDescription(
  query: string,
  intent: SearchIntent,
  supporting: readonly QueryPageRecord[],
): string {
  const topic = query.toLowerCase();
  const secondary = supporting[0]?.query.toLowerCase();
  const opener =
    intent === 'commercial'
      ? `Compare the best options for ${topic}`
      : intent === 'transactional'
        ? `Find ${topic} with current pricing and availability`
        : `Everything you need to know about ${topic}`;
  const detail = secondary ? `, including ${secondary}` : '';
  const close =
    intent === 'informational' ? '. Clear, practical answers.' : '. Updated with real data.';
  return truncate(`${opener}${detail}${close}`, 155);
}

function draftCta(intent: SearchIntent, commercialTarget?: string): string {
  if (intent === 'transactional' || intent === 'commercial') {
    return commercialTarget
      ? `Add a prominent CTA above the fold linking to ${commercialTarget}, and repeat it after the comparison section.`
      : 'Add a prominent CTA above the fold pointing at the relevant product or pricing page.';
  }
  return commercialTarget
    ? `Close with a soft, contextual CTA to ${commercialTarget} once the question has been fully answered.`
    : 'Close with a soft CTA to the most relevant next step (newsletter, related guide, or product page).';
}

/**
 * Suggest commercial pages this article should link to.
 *
 * Picks the highest-value commercial pages by revenue, then conversions, then
 * clicks - so links point at pages that demonstrably convert.
 */
function suggestCommercialLinks(
  sourcePath: string,
  index: InsightIndex,
): PageOptimization['internalLinksToAdd'] {
  const commercial = index.pages.filter(
    (page) => page.role === 'commercial' && page.path !== sourcePath,
  );
  const ranked = sortByDesc(
    commercial,
    (page) => (page.revenue ?? 0) * 100 + (page.conversions ?? 0) * 10 + page.clicks,
  );

  return take(ranked, 2).map((target) => ({
    sourceUrl: sourcePath,
    targetUrl: target.path,
    anchorText: pageLabel(target.path),
    placement: 'Within the body copy, at the first point the reader is ready to act.',
    reason:
      target.revenue && target.revenue > 0
        ? `${pageLabel(target.path)} generated ${formatCompact(target.revenue)} ${index.currency} from organic traffic in this period.`
        : `${pageLabel(target.path)} is a commercial page that this content naturally supports.`,
    priority: 'medium' as const,
  }));
}
