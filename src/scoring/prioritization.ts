/**
 * The prioritization engine.
 *
 * There is exactly one of these, and every skill routes through it. That is a
 * deliberate architectural constraint: if each skill scored its own findings,
 * a "high priority" technical issue and a "high priority" content gap would
 * mean different things, the top-3 list would be incomparable, and the user
 * would quietly stop trusting the ordering.
 *
 * The score is a weighted sum of normalized factors, every one of which is
 * retained on the result. Nothing is a black box: `rationale` is generated
 * from the factors that actually moved the number, so the explanation can
 * never drift from the computation.
 */

import type {
  EffortLevel,
  Priority,
  PriorityAssessment,
  PriorityFactor,
  SearchIntent,
} from '../core/types.js';
import { clamp, formatCompact, logNormalize, round } from '../core/util.js';
import { intentWeight } from '../data/insights.js';

/**
 * Factor weights.
 *
 * Opportunity size and ranking proximity dominate because they are the two
 * levers that most reliably convert effort into traffic. Revenue outranks raw
 * conversion count because a page earning $40/session deserves attention over
 * one converting more often at $2. Effort is a genuine input, not a
 * tie-breaker: a trivial fix worth 200 clicks beats a rewrite worth 260.
 */
export const FACTOR_WEIGHTS = {
  opportunitySize: 0.26,
  rankingProximity: 0.22,
  commercialIntent: 0.14,
  revenueValue: 0.14,
  conversionValue: 0.08,
  severity: 0.1,
  effort: 0.06,
} as const;

/** Impression volume treated as a "strong" opportunity for normalization. */
const IMPRESSION_MIDPOINT = 5_000;
/** Monthly revenue treated as "strong" for normalization. */
const REVENUE_MIDPOINT = 1_000;

const EFFORT_SCORES: Record<EffortLevel, number> = {
  trivial: 1,
  low: 0.8,
  medium: 0.5,
  high: 0.2,
};

const SEVERITY_SCORES: Record<Priority, number> = {
  critical: 1,
  high: 0.75,
  medium: 0.45,
  low: 0.2,
};

export interface PriorityInput {
  /** Impressions (or equivalent reach) for the opportunity in the period. */
  readonly impressions?: number;
  /** Current average position, when the item is keyword-shaped. */
  readonly position?: number;
  /** Position the fix would plausibly reach. Defaults to page-one mid. */
  readonly targetPosition?: number;
  readonly intent?: SearchIntent;
  /** Modeled incremental monthly clicks. */
  readonly estimatedMonthlyClicks?: number;
  /** Modeled incremental monthly revenue. */
  readonly estimatedMonthlyRevenue?: number;
  /** Observed conversion rate of the affected page, 0-1. */
  readonly conversionRate?: number;
  /** Intrinsic severity, for technical issues. */
  readonly severity?: Priority;
  readonly effort: EffortLevel;
  /** Organic clicks currently at risk, for technical issues. */
  readonly trafficAtRisk?: number;
  /** Site-wide clicks in the period, used to scale traffic-at-risk. */
  readonly siteClicks?: number;
}

/**
 * Score an opportunity and explain the score.
 *
 * Factors that do not apply to a given item (no revenue data, no position) are
 * omitted entirely rather than scored as zero. Scoring an unmeasurable factor
 * as zero would systematically punish every item on sites without GA4, which
 * would be an artefact of the tooling rather than a fact about the site.
 */
export function assessPriority(input: PriorityInput): PriorityAssessment {
  const factors: PriorityFactor[] = [];

  // --- Opportunity size ---------------------------------------------------
  if (input.impressions !== undefined && input.impressions > 0) {
    const score = logNormalize(input.impressions, IMPRESSION_MIDPOINT);
    factors.push({
      name: 'Opportunity size',
      score,
      weight: FACTOR_WEIGHTS.opportunitySize,
      explanation: `${formatCompact(input.impressions)} impressions in the period`,
    });
  } else if (input.trafficAtRisk !== undefined && input.trafficAtRisk > 0) {
    // Technical issues have no impressions of their own; the reach that matters
    // is the organic traffic flowing through the affected URLs.
    const siteClicks = input.siteClicks ?? 0;
    const score =
      siteClicks > 0
        ? clamp(input.trafficAtRisk / siteClicks, 0, 1) ** 0.5
        : logNormalize(input.trafficAtRisk, 500);
    factors.push({
      name: 'Traffic at risk',
      score,
      weight: FACTOR_WEIGHTS.opportunitySize,
      explanation: `${formatCompact(input.trafficAtRisk)} organic clicks flow through the affected URLs`,
    });
  }

  // --- Ranking proximity --------------------------------------------------
  if (input.position !== undefined && input.position > 0) {
    const score = rankingProximityScore(input.position, input.targetPosition);
    factors.push({
      name: 'Ranking proximity',
      score,
      weight: FACTOR_WEIGHTS.rankingProximity,
      explanation: describeProximity(input.position),
    });
  }

  // --- Commercial intent --------------------------------------------------
  if (input.intent) {
    factors.push({
      name: 'Commercial intent',
      score: intentWeight(input.intent),
      weight: FACTOR_WEIGHTS.commercialIntent,
      explanation: `${input.intent} intent`,
    });
  }

  // --- Revenue ------------------------------------------------------------
  if (input.estimatedMonthlyRevenue !== undefined && input.estimatedMonthlyRevenue > 0) {
    factors.push({
      name: 'Revenue value',
      score: logNormalize(input.estimatedMonthlyRevenue, REVENUE_MIDPOINT),
      weight: FACTOR_WEIGHTS.revenueValue,
      explanation: `modeled ${formatCompact(input.estimatedMonthlyRevenue)} incremental monthly revenue`,
    });
  }

  // --- Conversion ---------------------------------------------------------
  if (input.conversionRate !== undefined && input.conversionRate > 0) {
    // 5% organic conversion is an excellent rate; treat it as the ceiling.
    factors.push({
      name: 'Conversion value',
      score: clamp(input.conversionRate / 0.05, 0, 1),
      weight: FACTOR_WEIGHTS.conversionValue,
      explanation: `the affected page converts at ${round(input.conversionRate * 100, 2)}%`,
    });
  }

  // --- Severity -----------------------------------------------------------
  if (input.severity) {
    factors.push({
      name: 'Severity',
      score: SEVERITY_SCORES[input.severity],
      weight: FACTOR_WEIGHTS.severity,
      explanation: `${input.severity} technical severity`,
    });
  }

  // --- Effort -------------------------------------------------------------
  factors.push({
    name: 'Implementation effort',
    score: EFFORT_SCORES[input.effort],
    weight: FACTOR_WEIGHTS.effort,
    explanation: `${input.effort} effort to implement`,
  });

  // Re-normalize across only the factors that applied, so an item is never
  // penalised for data the site does not have.
  const totalWeight = factors.reduce((acc, factor) => acc + factor.weight, 0);
  const weighted = factors.reduce((acc, factor) => acc + factor.score * factor.weight, 0);
  const score = round(totalWeight > 0 ? (weighted / totalWeight) * 100 : 0, 1);

  return {
    priority: toPriority(score, input),
    score,
    factors,
    rationale: buildRationale(factors, score),
    effort: input.effort,
    estimatedMonthlyClicks: input.estimatedMonthlyClicks,
    estimatedMonthlyRevenue: input.estimatedMonthlyRevenue,
  };
}

/**
 * How close a ranking is to a meaningful improvement.
 *
 * Peaks at positions 8-14. Below that there is little headroom left; far
 * beyond it, a single content edit rarely moves the needle and the honest
 * recommendation is a larger investment.
 */
export function rankingProximityScore(position: number, targetPosition = 5): number {
  if (position <= targetPosition) {
    // Already at or above target: the remaining upside is small but real.
    return clamp(0.35 - (targetPosition - position) * 0.05, 0.05, 0.35);
  }
  const distance = position - targetPosition;
  // Gaussian centred just past the target, so 11-15 scores highest.
  const score = Math.exp(-((distance - 6) ** 2) / 50);
  return clamp(score, 0.05, 1);
}

function describeProximity(position: number): string {
  const rounded = round(position, 1);
  if (position <= 3) return `already ranking ${rounded} — limited remaining headroom`;
  if (position <= 10) return `ranking ${rounded}, within striking distance of the top 3`;
  if (position <= 20) return `ranking ${rounded} on page 2, one step from page 1`;
  if (position <= 40) return `ranking ${rounded} — needs substantial work to reach page 1`;
  return `ranking ${rounded} — page 1 is not realistic without new content`;
}

/**
 * Map a 0-100 score onto a band.
 *
 * `critical` is intentionally not reachable by score alone: a thing is
 * critical when it is actively destroying existing traffic, which is a
 * categorical fact about the issue, not a point on a continuum.
 */
function toPriority(score: number, input: PriorityInput): Priority {
  if (input.severity === 'critical' && (input.trafficAtRisk ?? 0) > 0) return 'critical';
  if (score >= 70) return 'high';
  if (score >= 45) return 'medium';
  return 'low';
}

/** Assemble the explanation from the factors that actually drove the score. */
function buildRationale(factors: readonly PriorityFactor[], score: number): string {
  const contributions = factors
    .map((factor) => ({ factor, contribution: factor.score * factor.weight }))
    .sort((a, b) => b.contribution - a.contribution);

  const drivers = contributions
    .filter((item) => item.factor.score >= 0.4)
    .slice(0, 3)
    .map((item) => item.factor.explanation);

  const drags = contributions
    .filter((item) => item.factor.score < 0.3)
    .slice(0, 1)
    .map((item) => item.factor.explanation);

  if (drivers.length === 0) {
    return `Scored ${score}/100. No individual factor is strong; treat this as a low-urgency item.`;
  }

  const head = `Scored ${score}/100, driven by ${joinWithAnd(drivers)}`;
  return drags.length > 0 ? `${head}. Held back by ${drags[0]}.` : `${head}.`;
}

function joinWithAnd(items: readonly string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function comparePriority(a: PriorityAssessment, b: PriorityAssessment): number {
  const byBand = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  return byBand !== 0 ? byBand : b.score - a.score;
}

export function priorityRank(priority: Priority): number {
  return PRIORITY_RANK[priority];
}

/** Infer effort from the shape of the work. Keeps callers consistent. */
export function inferEffort(
  kind: 'metadata' | 'content-edit' | 'new-content' | 'dev' | 'link',
): EffortLevel {
  switch (kind) {
    case 'metadata':
      return 'trivial';
    case 'link':
      return 'low';
    case 'content-edit':
      return 'medium';
    case 'dev':
      return 'medium';
    case 'new-content':
      return 'high';
  }
}
