/**
 * The joined view: search + traffic + conversions + crawl, per page and per query.
 *
 * This is the module that makes the whole product more than a Search Console
 * re-skin. On its own, GSC says "this keyword ranks 12th". GA4 says "this page
 * converts at 4%". Joined, they say "this keyword ranks 12th on a page that
 * converts at 4% and earns $18 per organic session, so moving it to page one
 * is worth roughly $2,400/month" - which is a business case, not a metric.
 *
 * The join key is the canonical path produced by `core/urls.ts`. Everything
 * upstream normalizes to it, so the join here is a straight map lookup rather
 * than fuzzy matching.
 */

import type {
  LandingPageAnalytics,
  PagePerformanceRecord,
  CrawledPage,
  QueryPageRecord,
  SearchIntent,
  SeoDataset,
} from '../core/types.js';
import { classifyPageRole, toPath, type PageRole } from '../core/urls.js';
import { groupBy, ratio, round, sortByDesc, sum, weightedMean } from '../core/util.js';

// ---------------------------------------------------------------------------
// Intent classification
// ---------------------------------------------------------------------------

const TRANSACTIONAL_MARKERS = [
  'buy',
  'price',
  'pricing',
  'cost',
  'cheap',
  'discount',
  'coupon',
  'deal',
  'order',
  'shop',
  'purchase',
  'for sale',
  'subscription',
  'quote',
  'hire',
  'book',
];
const COMMERCIAL_MARKERS = [
  'best',
  'top',
  'review',
  'reviews',
  'vs',
  'versus',
  'compare',
  'comparison',
  'alternative',
  'alternatives',
  'which',
  'rating',
  'ranked',
];
const INFORMATIONAL_MARKERS = [
  'how',
  'what',
  'why',
  'when',
  'guide',
  'tutorial',
  'tips',
  'ideas',
  'examples',
  'meaning',
  'definition',
  'explained',
  'learn',
  'can',
  'does',
  'is',
];

/**
 * Classify search intent from the query text.
 *
 * This is a heuristic and is labelled `inferred` wherever it surfaces. Ordering
 * matters: "best running shoes price" is transactional, not commercial, so
 * transactional markers are tested first.
 */
export function classifyIntent(query: string): SearchIntent {
  const normalized = ` ${query.toLowerCase().trim()} `;
  const hasMarker = (markers: readonly string[]): boolean =>
    markers.some(
      (marker) => normalized.includes(` ${marker} `) || normalized.startsWith(` ${marker} `),
    );

  if (hasMarker(TRANSACTIONAL_MARKERS)) return 'transactional';
  if (hasMarker(COMMERCIAL_MARKERS)) return 'commercial';
  if (hasMarker(INFORMATIONAL_MARKERS)) return 'informational';
  // A short branded-looking query with no modifiers is usually navigational.
  if (normalized.trim().split(/\s+/).length <= 2) return 'navigational';
  return 'informational';
}

/** How much commercial weight an intent carries in prioritization (0-1). */
export function intentWeight(intent: SearchIntent): number {
  switch (intent) {
    case 'transactional':
      return 1;
    case 'commercial':
      return 0.8;
    case 'navigational':
      return 0.3;
    case 'informational':
      return 0.45;
  }
}

// ---------------------------------------------------------------------------
// Page insight
// ---------------------------------------------------------------------------

export interface PageInsight {
  readonly path: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
  // --- GA4, when connected -------------------------------------------------
  readonly sessions?: number;
  readonly engagementRate?: number;
  readonly conversions?: number;
  readonly revenue?: number;
  /** Revenue per organic session. The key input to value-weighted priority. */
  readonly revenuePerSession?: number;
  /** Conversions per organic session. */
  readonly conversionRate?: number;
  // --- Crawl, when available ----------------------------------------------
  readonly title?: string;
  readonly metaDescription?: string;
  readonly h1?: string;
  readonly wordCount?: number;
  readonly canonical?: string;
  readonly statusCode?: number;
  readonly internalLinksIn: number;
  readonly internalLinksOut: number;
  // --- Derived -------------------------------------------------------------
  readonly role: PageRole;
  readonly topQueries: readonly QueryPageRecord[];
  readonly performance?: PagePerformanceRecord;
}

export interface QueryInsight {
  readonly query: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly ctr: number;
  readonly position: number;
  readonly intent: SearchIntent;
  /** The page ranking best for this query, by clicks then impressions. */
  readonly bestPage?: string;
  /** Every page that ranks for this query - the cannibalization signal. */
  readonly pages: readonly QueryPageRecord[];
}

/**
 * A single pre-computed view of the dataset.
 *
 * Built once per run and handed to every intelligence module, so that eight
 * skills cannot disagree about what a page's conversion rate is.
 */
export interface InsightIndex {
  readonly pages: readonly PageInsight[];
  readonly queries: readonly QueryInsight[];
  readonly pagesByPath: ReadonlyMap<string, PageInsight>;
  readonly queriesByText: ReadonlyMap<string, QueryInsight>;
  /** Site-wide revenue per organic session, used when a page has no own data. */
  readonly siteRevenuePerSession: number;
  readonly siteConversionRate: number;
  readonly currency: string;
  readonly hasAnalytics: boolean;
  readonly hasCrawl: boolean;
  readonly hasRevenue: boolean;
}

export function buildInsightIndex(dataset: SeoDataset): InsightIndex {
  const analyticsByPath = new Map<string, LandingPageAnalytics>(
    (dataset.analytics?.organicLandingPages ?? []).map((page) => [toPath(page.path), page]),
  );
  const crawlByPath = new Map<string, CrawledPage>(
    (dataset.crawl?.pages ?? []).map((page) => [toPath(page.url), page]),
  );
  const performanceByPath = new Map<string, PagePerformanceRecord>(
    (dataset.performance?.records ?? []).map((record) => [toPath(record.url), record]),
  );

  const inboundLinks = countInboundLinks(dataset.crawl?.pages ?? []);
  const queryPagesByPage = groupBy(dataset.search.queryPages, (record) => record.page);
  const queryPagesByQuery = groupBy(dataset.search.queryPages, (record) => record.query);

  const commercialPatterns: readonly string[] = [];

  // --- Pages ---------------------------------------------------------------
  const pages: PageInsight[] = dataset.search.pages.map((page) => {
    const path = page.page;
    const analytics = analyticsByPath.get(path);
    const crawl = crawlByPath.get(path);
    const sessions = analytics?.sessions;
    const revenue = analytics?.revenue;
    const conversions = analytics?.conversions;

    return {
      path,
      clicks: page.clicks,
      impressions: page.impressions,
      ctr: page.ctr,
      position: page.position,
      sessions,
      engagementRate: analytics?.engagementRate,
      conversions,
      revenue,
      revenuePerSession:
        sessions && revenue !== undefined ? round(ratio(revenue, sessions), 4) : undefined,
      conversionRate:
        sessions && conversions !== undefined ? round(ratio(conversions, sessions), 4) : undefined,
      title: crawl?.title,
      metaDescription: crawl?.metaDescription,
      h1: crawl?.h1[0],
      wordCount: crawl?.wordCount,
      canonical: crawl?.canonical,
      statusCode: crawl?.statusCode,
      internalLinksIn: inboundLinks.get(path)?.size ?? 0,
      internalLinksOut: crawl?.internalLinks.length ?? 0,
      role: classifyPageRole(path, commercialPatterns),
      topQueries: sortByDesc(
        queryPagesByPage.get(path) ?? [],
        (record) => record.impressions,
      ).slice(0, 20),
      performance: performanceByPath.get(path),
    };
  });

  // Pages that GA4 knows about but Search Console does not - typically pages
  // that receive organic traffic through queries too rare for GSC to report.
  for (const [path, analytics] of analyticsByPath) {
    if (pages.some((page) => page.path === path)) continue;
    const crawl = crawlByPath.get(path);
    pages.push({
      path,
      clicks: 0,
      impressions: 0,
      ctr: 0,
      position: 0,
      sessions: analytics.sessions,
      engagementRate: analytics.engagementRate,
      conversions: analytics.conversions,
      revenue: analytics.revenue,
      revenuePerSession: round(ratio(analytics.revenue, analytics.sessions), 4),
      conversionRate: round(ratio(analytics.conversions, analytics.sessions), 4),
      title: crawl?.title,
      metaDescription: crawl?.metaDescription,
      h1: crawl?.h1[0],
      wordCount: crawl?.wordCount,
      canonical: crawl?.canonical,
      statusCode: crawl?.statusCode,
      internalLinksIn: inboundLinks.get(path)?.size ?? 0,
      internalLinksOut: crawl?.internalLinks.length ?? 0,
      role: classifyPageRole(path, commercialPatterns),
      topQueries: [],
      performance: performanceByPath.get(path),
    });
  }

  // --- Queries -------------------------------------------------------------
  const queries: QueryInsight[] = dataset.search.queries.map((query) => {
    const related = sortByDesc(
      queryPagesByQuery.get(query.query) ?? [],
      (record) => record.clicks * 1000 + record.impressions,
    );
    return {
      query: query.query,
      clicks: query.clicks,
      impressions: query.impressions,
      ctr: query.ctr,
      position: query.position,
      intent: classifyIntent(query.query),
      bestPage: related[0]?.page,
      pages: related,
    };
  });

  // --- Site-level economics ------------------------------------------------
  const totals = dataset.analytics?.totals;
  const siteRevenuePerSession = totals ? round(ratio(totals.revenue, totals.sessions), 4) : 0;
  const siteConversionRate = totals ? round(ratio(totals.conversions, totals.sessions), 4) : 0;

  return {
    pages,
    queries,
    pagesByPath: new Map(pages.map((page) => [page.path, page])),
    queriesByText: new Map(queries.map((query) => [query.query, query])),
    siteRevenuePerSession,
    siteConversionRate,
    currency: dataset.analytics?.currency ?? 'USD',
    hasAnalytics: dataset.analytics !== undefined,
    hasCrawl: dataset.crawl !== undefined,
    hasRevenue: (totals?.revenue ?? 0) > 0,
  };
}

/** Map of target path -> set of source paths linking to it. */
function countInboundLinks(pages: readonly CrawledPage[]): Map<string, Set<string>> {
  const inbound = new Map<string, Set<string>>();
  for (const page of pages) {
    const source = toPath(page.url);
    for (const link of page.internalLinks) {
      const target = toPath(link.href);
      if (target === source) continue;
      const existing = inbound.get(target);
      if (existing) existing.add(source);
      else inbound.set(target, new Set([source]));
    }
  }
  return inbound;
}

// ---------------------------------------------------------------------------
// Economic modelling
// ---------------------------------------------------------------------------

/**
 * Expected organic CTR at a given average position.
 *
 * Derived from the widely-replicated shape of position-vs-CTR studies. Values
 * are approximate by nature, so anything computed from this curve is tagged
 * `modeled`, never `observed`, and the assumption is carried in the provenance.
 */
const CTR_BY_POSITION: readonly number[] = [
  0.275, 0.152, 0.099, 0.071, 0.053, 0.041, 0.033, 0.027, 0.023, 0.021, 0.019, 0.017, 0.015, 0.013,
  0.012, 0.011, 0.01, 0.009, 0.008, 0.008,
];

export function expectedCtr(position: number): number {
  if (position <= 0) return 0;
  if (position >= CTR_BY_POSITION.length) {
    // Beyond position 20, CTR decays slowly toward zero.
    return Math.max(0.001, 0.008 * (CTR_BY_POSITION.length / position));
  }
  const lower = Math.floor(position);
  const upper = Math.min(Math.ceil(position), CTR_BY_POSITION.length);
  const lowerCtr = CTR_BY_POSITION[lower - 1] ?? 0.008;
  const upperCtr = CTR_BY_POSITION[upper - 1] ?? 0.008;
  if (lower === upper) return lowerCtr;
  const fraction = position - lower;
  return lowerCtr + (upperCtr - lowerCtr) * fraction;
}

/**
 * Modeled additional monthly clicks from moving a query to `targetPosition`.
 *
 * Uses the query's own impressions, so it is grounded in observed demand
 * rather than third-party volume estimates. Weekly impressions are scaled to a
 * month by 30/`periodDays`.
 */
export function estimateClickGain(input: {
  impressions: number;
  currentPosition: number;
  targetPosition: number;
  currentClicks: number;
  periodDays: number;
}): number {
  const targetCtr = expectedCtr(input.targetPosition);
  const projectedClicks = input.impressions * targetCtr;
  const gain = Math.max(0, projectedClicks - input.currentClicks);
  const monthlyScale = input.periodDays > 0 ? 30 / input.periodDays : 1;
  return Math.round(gain * monthlyScale);
}

/** Modeled monthly revenue from a click gain, using page-then-site economics. */
export function estimateRevenueGain(
  clickGain: number,
  page: PageInsight | undefined,
  index: InsightIndex,
): number | undefined {
  if (!index.hasRevenue) return undefined;
  const perSession = page?.revenuePerSession ?? index.siteRevenuePerSession;
  if (!perSession || perSession <= 0) return undefined;
  return round(clickGain * perSession, 0);
}

/** Aggregate weighted position across a set of records. */
export function aggregatePosition(
  records: readonly { position: number; impressions: number }[],
): number {
  return round(
    weightedMean(records.map((record) => ({ value: record.position, weight: record.impressions }))),
    2,
  );
}

export function totalImpressions(records: readonly { impressions: number }[]): number {
  return sum(records.map((record) => record.impressions));
}

export function totalClicks(records: readonly { clicks: number }[]): number {
  return sum(records.map((record) => record.clicks));
}
