/**
 * The SEO Health Score.
 *
 * A single 0-100 number is only useful if the user can see exactly why they
 * got it. Every category here is computed from observed data with a stated
 * rule, carries the evidence that produced it, and explains itself in a
 * sentence. There is no arbitrary constant that says "start everyone at 70".
 *
 * Categories whose underlying capability is not connected are marked
 * `measured: false` and their weight is redistributed across the rest. A site
 * without GA4 is not penalised for lacking GA4 - it is scored on what is
 * actually known about it.
 */

import type {
  Evidence,
  HealthCategory,
  HealthCategoryId,
  HealthScore,
  TechnicalIssue,
} from '../core/types.js';
import { clamp, formatCompact, formatPercent, ratio, round, sum } from '../core/util.js';
import { expectedCtr, type InsightIndex } from '../data/insights.js';

/** Baseline weights. Redistributed proportionally when a category is unmeasured. */
export const CATEGORY_WEIGHTS: Record<HealthCategoryId, number> = {
  technical: 0.22,
  content: 0.2,
  visibility: 0.22,
  ctr: 0.16,
  'internal-linking': 0.12,
  performance: 0.08,
};

const CATEGORY_LABELS: Record<HealthCategoryId, string> = {
  technical: 'Technical SEO',
  content: 'Content',
  visibility: 'Organic visibility',
  ctr: 'Click-through rate',
  'internal-linking': 'Internal linking',
  performance: 'Page performance',
};

export const HEALTH_METHODOLOGY = [
  'Each category is scored 0-100 from observed data, then combined using the weights shown.',
  'Categories that cannot be measured (because a data source is not connected) are excluded,',
  'and their weight is redistributed proportionally across the remaining categories, so the',
  'score always reflects what is actually known about this site rather than what is missing.',
].join(' ');

export interface HealthInput {
  readonly index: InsightIndex;
  readonly technicalIssues: readonly TechnicalIssue[];
  readonly cannibalizationCount: number;
  readonly contentGapCount: number;
  readonly orphanCount: number;
  /** Previous run's per-category scores, for deltas. */
  readonly previous?: Readonly<Partial<Record<HealthCategoryId, number>>>;
  readonly hasCrawl: boolean;
  readonly hasPerformance: boolean;
  /**
   * Timestamp for this computation. Supplied by the caller rather than read
   * from the clock so that the same inputs always produce byte-identical
   * output - which is what makes snapshots comparable and the generated
   * examples reproducible in CI.
   */
  readonly now?: string;
}

function evidence(
  label: string,
  value: string | number,
  confidence: Evidence['confidence'] = 'derived',
  source: Evidence['source'] = 'derived',
): Evidence {
  return { label, value, source, confidence };
}

// ---------------------------------------------------------------------------
// Category scorers
// ---------------------------------------------------------------------------

/**
 * Technical: penalise issues in proportion to the traffic they endanger.
 *
 * Counting issues alone would rank a site with 40 missing meta descriptions on
 * zero-traffic pages below one with a single canonical bug on its top revenue
 * page. Impact, not volume, is what a consultant reacts to.
 */
function scoreTechnical(input: HealthInput): HealthCategory {
  const totalClicks = sum(input.index.pages.map((page) => page.clicks));
  const issues = input.technicalIssues;

  const penaltyWeights: Record<string, number> = {
    critical: 25,
    high: 12,
    medium: 5,
    low: 1.5,
  };

  let penalty = 0;
  for (const issue of issues) {
    const base = penaltyWeights[issue.severity] ?? 3;
    // Scale by the share of site traffic at risk, with a floor so that issues
    // on zero-traffic pages still count for something.
    const share = totalClicks > 0 ? clamp(issue.trafficAtRisk / totalClicks, 0, 1) : 0;
    penalty += base * (0.35 + 0.65 * Math.sqrt(share));
  }

  const score = round(clamp(100 - penalty, 0, 100), 1);
  const critical = issues.filter((issue) => issue.severity === 'critical').length;
  const high = issues.filter((issue) => issue.severity === 'high').length;

  return {
    id: 'technical',
    label: CATEGORY_LABELS.technical,
    score,
    weight: CATEGORY_WEIGHTS.technical,
    previousScore: input.previous?.technical ?? null,
    measured: input.hasCrawl,
    explanation: input.hasCrawl
      ? `${issues.length} technical ${issues.length === 1 ? 'issue' : 'issues'} detected (${critical} critical, ${high} high), weighted by the organic traffic each one puts at risk.`
      : 'Not measured — no crawl data is available.',
    inputs: [
      evidence('Total issues', issues.length),
      evidence('Critical issues', critical),
      evidence('High-severity issues', high),
      evidence('Clicks on affected URLs', formatCompact(sum(issues.map((i) => i.trafficAtRisk)))),
    ],
  };
}

/**
 * Visibility: what share of impressions sit in positions that earn clicks.
 *
 * Average position across a whole site is a famously misleading number - one
 * long tail of position-80 queries drags it down while page-one rankings are
 * unchanged. Distribution answers the real question: how much of this site's
 * demand is actually visible?
 */
function scoreVisibility(input: HealthInput): HealthCategory {
  const pages = input.index.pages.filter((page) => page.impressions > 0);
  const totalImpressions = sum(pages.map((page) => page.impressions));

  if (totalImpressions === 0) {
    return {
      id: 'visibility',
      label: CATEGORY_LABELS.visibility,
      score: 0,
      weight: CATEGORY_WEIGHTS.visibility,
      previousScore: input.previous?.visibility ?? null,
      measured: false,
      explanation: 'Not measured — no impressions recorded in this period.',
      inputs: [],
    };
  }

  const bucket = (min: number, max: number): number =>
    sum(pages.filter((p) => p.position >= min && p.position < max).map((p) => p.impressions));

  const topThree = bucket(0.1, 3.5);
  const pageOne = bucket(3.5, 10.5);
  const pageTwo = bucket(10.5, 20.5);

  // Weighted so that top-3 visibility is worth roughly twice page-2 presence.
  const score = round(
    clamp(((topThree * 1 + pageOne * 0.7 + pageTwo * 0.25) / totalImpressions) * 100, 0, 100),
    1,
  );

  return {
    id: 'visibility',
    label: CATEGORY_LABELS.visibility,
    score,
    weight: CATEGORY_WEIGHTS.visibility,
    previousScore: input.previous?.visibility ?? null,
    measured: true,
    explanation: `${formatPercent(ratio(topThree + pageOne, totalImpressions), 0)} of impressions rank on page 1, ${formatPercent(ratio(pageTwo, totalImpressions), 0)} on page 2.`,
    inputs: [
      evidence('Impressions in positions 1-3', formatCompact(topThree), 'observed', 'gsc'),
      evidence('Impressions in positions 4-10', formatCompact(pageOne), 'observed', 'gsc'),
      evidence('Impressions in positions 11-20', formatCompact(pageTwo), 'observed', 'gsc'),
    ],
  };
}

/**
 * CTR: actual clicks against what the site's own rankings should earn.
 *
 * Comparing to a fixed target CTR would just re-measure ranking. Comparing to
 * the position-adjusted expectation isolates the thing the site controls -
 * whether its titles and descriptions earn the click it already ranks for.
 */
function scoreCtr(input: HealthInput): HealthCategory {
  const pages = input.index.pages.filter((page) => page.impressions >= 100);
  if (pages.length === 0) {
    return {
      id: 'ctr',
      label: CATEGORY_LABELS.ctr,
      score: 0,
      weight: CATEGORY_WEIGHTS.ctr,
      previousScore: input.previous?.ctr ?? null,
      measured: false,
      explanation: 'Not measured — no page has enough impressions to judge CTR reliably.',
      inputs: [],
    };
  }

  const actualClicks = sum(pages.map((page) => page.clicks));
  const expectedClicks = sum(pages.map((page) => page.impressions * expectedCtr(page.position)));
  const performance = ratio(actualClicks, expectedClicks, 0);

  // Meeting expectation scores 75; beating it by a third reaches 100.
  const score = round(clamp(performance * 75, 0, 100), 1);
  const underperforming = pages.filter(
    (page) => page.ctr < expectedCtr(page.position) * 0.7,
  ).length;

  return {
    id: 'ctr',
    label: CATEGORY_LABELS.ctr,
    score,
    weight: CATEGORY_WEIGHTS.ctr,
    previousScore: input.previous?.ctr ?? null,
    measured: true,
    explanation: `Pages earn ${formatPercent(performance, 0)} of the clicks their positions should produce. ${underperforming} ${underperforming === 1 ? 'page is' : 'pages are'} materially under-performing.`,
    inputs: [
      evidence('Actual clicks', formatCompact(actualClicks), 'observed', 'gsc'),
      evidence(
        'Expected clicks at these positions',
        formatCompact(Math.round(expectedClicks)),
        'modeled',
      ),
      evidence('Under-performing pages', underperforming),
    ],
  };
}

/** Content: gaps, cannibalization and thin pages against the site's own footprint. */
function scoreContent(input: HealthInput): HealthCategory {
  const pages = input.index.pages;
  const withImpressions = pages.filter((page) => page.impressions > 0).length || 1;

  const gapPenalty = clamp(input.contentGapCount * 4, 0, 35);
  const cannibalPenalty = clamp(input.cannibalizationCount * 6, 0, 30);
  const thinPages = pages.filter(
    (page) => page.wordCount !== undefined && page.wordCount < 300 && page.impressions > 50,
  ).length;
  const thinPenalty = clamp(ratio(thinPages, withImpressions) * 100, 0, 20);

  const score = round(clamp(100 - gapPenalty - cannibalPenalty - thinPenalty, 0, 100), 1);

  return {
    id: 'content',
    label: CATEGORY_LABELS.content,
    score,
    weight: CATEGORY_WEIGHTS.content,
    previousScore: input.previous?.content ?? null,
    measured: true,
    explanation: `${input.contentGapCount} unserved topic ${input.contentGapCount === 1 ? 'gap' : 'gaps'}, ${input.cannibalizationCount} cannibalization ${input.cannibalizationCount === 1 ? 'conflict' : 'conflicts'}${input.hasCrawl ? `, ${thinPages} thin ${thinPages === 1 ? 'page' : 'pages'}` : ''}.`,
    inputs: [
      evidence('Content gaps', input.contentGapCount),
      evidence('Cannibalization conflicts', input.cannibalizationCount),
      ...(input.hasCrawl ? [evidence('Thin pages (<300 words with traffic)', thinPages)] : []),
    ],
  };
}

/**
 * Internal linking: are commercial pages actually linked to?
 *
 * Orphans are the obvious failure, but the more common one is a money page
 * with two inbound links while thirty blog posts link to each other.
 */
function scoreInternalLinking(input: HealthInput): HealthCategory {
  if (!input.hasCrawl) {
    return {
      id: 'internal-linking',
      label: CATEGORY_LABELS['internal-linking'],
      score: 0,
      weight: CATEGORY_WEIGHTS['internal-linking'],
      previousScore: input.previous?.['internal-linking'] ?? null,
      measured: false,
      explanation: 'Not measured — no crawl data is available.',
      inputs: [],
    };
  }

  const pages = input.index.pages.filter((page) => page.statusCode === 200 || page.impressions > 0);
  const commercial = pages.filter((page) => page.role === 'commercial');
  const underLinked = commercial.filter((page) => page.internalLinksIn < 3).length;
  const orphanPenalty = clamp(input.orphanCount * 5, 0, 40);
  const commercialPenalty =
    commercial.length > 0 ? clamp(ratio(underLinked, commercial.length) * 45, 0, 45) : 0;

  const score = round(clamp(100 - orphanPenalty - commercialPenalty, 0, 100), 1);

  return {
    id: 'internal-linking',
    label: CATEGORY_LABELS['internal-linking'],
    score,
    weight: CATEGORY_WEIGHTS['internal-linking'],
    previousScore: input.previous?.['internal-linking'] ?? null,
    measured: true,
    explanation: `${input.orphanCount} orphan-like ${input.orphanCount === 1 ? 'page' : 'pages'}, and ${underLinked} of ${commercial.length} commercial pages have fewer than 3 internal links pointing at them.`,
    inputs: [
      evidence('Orphan-like pages', input.orphanCount),
      evidence('Under-linked commercial pages', underLinked),
      evidence('Commercial pages found', commercial.length),
    ],
  };
}

/** Performance: Core Web Vitals against Google's own thresholds. */
function scorePerformance(input: HealthInput): HealthCategory {
  const records = input.index.pages
    .map((page) => page.performance)
    .filter((record): record is NonNullable<typeof record> => record !== undefined);

  if (!input.hasPerformance || records.length === 0) {
    return {
      id: 'performance',
      label: CATEGORY_LABELS.performance,
      score: 0,
      weight: CATEGORY_WEIGHTS.performance,
      previousScore: input.previous?.performance ?? null,
      measured: false,
      explanation: 'Not measured — no page performance data was collected.',
      inputs: [],
    };
  }

  const scores = records
    .map((record) => record.performanceScore)
    .filter((value): value is number => typeof value === 'number');
  const averageScore = scores.length > 0 ? sum(scores) / scores.length : 0;

  // Google's "good" LCP threshold is 2.5s.
  const lcpValues = records
    .map((record) => record.lcpMs)
    .filter((value): value is number => typeof value === 'number');
  const goodLcp = lcpValues.filter((value) => value <= 2_500).length;

  const score = round(clamp(averageScore, 0, 100), 1);

  return {
    id: 'performance',
    label: CATEGORY_LABELS.performance,
    score,
    weight: CATEGORY_WEIGHTS.performance,
    previousScore: input.previous?.performance ?? null,
    measured: true,
    explanation: `Average Lighthouse performance ${round(averageScore, 0)}/100 across ${records.length} tested ${records.length === 1 ? 'page' : 'pages'}; ${goodLcp}/${lcpValues.length} meet the 2.5s LCP threshold.`,
    inputs: [
      evidence('Pages tested', records.length, 'observed', 'psi'),
      evidence('Average performance score', round(averageScore, 0), 'observed', 'psi'),
      evidence('Pages with good LCP', `${goodLcp}/${lcpValues.length}`, 'observed', 'psi'),
    ],
  };
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

export function computeHealthScore(input: HealthInput): HealthScore {
  const categories: HealthCategory[] = [
    scoreTechnical(input),
    scoreContent(input),
    scoreVisibility(input),
    scoreCtr(input),
    scoreInternalLinking(input),
    scorePerformance(input),
  ];

  const measured = categories.filter((category) => category.measured);
  const measuredWeight = sum(measured.map((category) => category.weight));

  // Redistribute the weight of unmeasured categories proportionally.
  const normalized = categories.map((category) =>
    category.measured && measuredWeight > 0
      ? { ...category, weight: round(category.weight / measuredWeight, 4) }
      : { ...category, weight: 0 },
  );

  const score = round(sum(normalized.map((category) => category.score * category.weight)), 1);

  const previousScores = normalized
    .filter((category) => category.measured && category.previousScore !== null)
    .map((category) => (category.previousScore as number) * category.weight);
  const previousScore =
    previousScores.length > 0 && input.previous ? round(sum(previousScores), 1) : null;

  return {
    score,
    previousScore,
    delta: previousScore === null ? null : round(score - previousScore, 1),
    grade: toGrade(score),
    categories: normalized,
    methodology: HEALTH_METHODOLOGY,
    computedAt: input.now ?? new Date().toISOString(),
  };
}

export function toGrade(score: number): HealthScore['grade'] {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 50) return 'fair';
  return 'poor';
}

/** Extract per-category scores for storage in a snapshot. */
export function categoryScores(health: HealthScore): Partial<Record<HealthCategoryId, number>> {
  const result: Partial<Record<HealthCategoryId, number>> = {};
  for (const category of health.categories) {
    if (category.measured) result[category.id] = category.score;
  }
  return result;
}
