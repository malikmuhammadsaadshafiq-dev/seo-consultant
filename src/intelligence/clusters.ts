/**
 * Skill 2 - Content clusters (hub and spoke) and cannibalization.
 *
 * Clusters are built from the site's *own* Search Console queries rather than
 * from a keyword tool's idea of a topic. That distinction is the whole point:
 * a generic tool tells you what the market searches for, while this tells you
 * what Google already associates with this site - which is where incremental
 * effort actually compounds.
 *
 * The algorithm is intentionally simple and explainable:
 *
 *   1. Score every token by the impressions of the queries containing it.
 *   2. Take the strongest tokens as candidate pillars.
 *   3. Attach each query to its best-matching pillar.
 *   4. Group each pillar's queries into spokes by token similarity.
 *   5. A spoke with real demand and no page dedicated to it is a gap.
 *
 * A clever black-box clustering algorithm would be harder to justify to a
 * client, and "why is this in that cluster?" is a question people ask.
 */

import type {
  CannibalizationSignal,
  CannibalizationUrl,
  ClusterGap,
  ClusterSpoke,
  Priority,
  TopicCluster,
} from '../core/types.js';
import { pageLabel } from '../core/urls.js';
import {
  round,
  sortByDesc,
  stableId,
  stem,
  stemAll,
  sum,
  take,
  titleCase,
  tokenize,
  tokenSimilarity,
} from '../core/util.js';
import {
  aggregatePosition,
  classifyIntent,
  type InsightIndex,
  type QueryInsight,
} from '../data/insights.js';

export interface ClusterOptions {
  readonly index: InsightIndex;
  readonly minImpressions?: number;
  /** Maximum clusters to return, strongest first. */
  readonly maxClusters?: number;
}

/** A cluster needs at least this many distinct queries to be meaningful. */
const MIN_QUERIES_PER_CLUSTER = 3;

// ---------------------------------------------------------------------------
// Clustering
// ---------------------------------------------------------------------------

export function buildClusters(options: ClusterOptions): TopicCluster[] {
  const { index } = options;
  const minImpressions = options.minImpressions ?? 20;

  const queries = index.queries.filter(
    (query) => query.impressions >= minImpressions && tokenize(query.query).length > 0,
  );
  if (queries.length === 0) return [];

  const pillars = selectPillarTokens(queries);
  const assignments = assignQueriesToPillars(queries, pillars);

  const clusters: TopicCluster[] = [];
  for (const [pillarToken, members] of assignments) {
    if (members.length < MIN_QUERIES_PER_CLUSTER) continue;

    const spokes = buildSpokes(members, index);
    const pillarQuery = sortByDesc(members, (query) => query.impressions)[0];
    const pillarUrl = findPillarUrl(members, index);

    clusters.push({
      id: stableId('cluster', pillarToken),
      pillar: titleCase(pillarLabel(pillarToken, members)),
      intent: classifyIntent(pillarQuery?.query ?? pillarToken),
      totalImpressions: sum(members.map((query) => query.impressions)),
      totalClicks: sum(members.map((query) => query.clicks)),
      averagePosition: aggregatePosition(members),
      pillarUrl,
      spokes,
      gaps: findGaps(spokes, members),
      cannibalization: findCannibalization(members, index),
    });
  }

  return take(
    sortByDesc(clusters, (cluster) => cluster.totalImpressions),
    options.maxClusters ?? 12,
  );
}

/**
 * Choose pillar tokens by impression-weighted frequency.
 *
 * Weighting by impressions rather than raw query count keeps the clusters
 * aligned with actual demand: fifty near-duplicate long-tail queries should
 * not outweigh one term carrying most of the site's visibility.
 */
export function selectPillarTokens(queries: readonly QueryInsight[], limit = 20): string[] {
  const weights = new Map<string, number>();
  const documentCount = new Map<string, number>();

  for (const query of queries) {
    const tokens = new Set(tokenize(query.query).map(stem));
    for (const token of tokens) {
      weights.set(token, (weights.get(token) ?? 0) + query.impressions);
      documentCount.set(token, (documentCount.get(token) ?? 0) + 1);
    }
  }

  const candidates = [...weights.entries()]
    // A pillar must appear across several distinct queries, otherwise it is a
    // one-off phrase rather than a topic.
    .filter(
      ([token, weight]) => (documentCount.get(token) ?? 0) >= MIN_QUERIES_PER_CLUSTER && weight > 0,
    )
    .filter(([token]) => token.length > 2);

  return take(
    candidates.sort((a, b) => b[1] - a[1]).map(([token]) => token),
    limit,
  );
}

/**
 * Attach each query to exactly one pillar - the strongest pillar token it
 * contains. Single membership keeps the output readable; a query that spans
 * two topics belongs to the bigger one, which is how an editor would file it.
 */
function assignQueriesToPillars(
  queries: readonly QueryInsight[],
  pillars: readonly string[],
): Map<string, QueryInsight[]> {
  const rank = new Map(pillars.map((token, index) => [token, index]));
  const assignments = new Map<string, QueryInsight[]>();

  for (const query of queries) {
    const tokens = new Set(tokenize(query.query).map(stem));
    let best: string | undefined;
    let bestRank = Number.POSITIVE_INFINITY;
    for (const token of tokens) {
      const tokenRank = rank.get(token);
      if (tokenRank !== undefined && tokenRank < bestRank) {
        bestRank = tokenRank;
        best = token;
      }
    }
    if (!best) continue;
    const existing = assignments.get(best);
    if (existing) existing.push(query);
    else assignments.set(best, [query]);
  }

  return assignments;
}

/** Human-readable pillar name: the shortest high-volume query containing it. */
function pillarLabel(token: string, members: readonly QueryInsight[]): string {
  const ranked = sortByDesc(members, (query) => query.impressions);
  const concise = ranked.find((query) => tokenize(query.query).length <= 3);
  return concise?.query ?? ranked[0]?.query ?? token;
}

/**
 * Group a pillar's queries into spokes - one sub-topic, one page.
 *
 * Grouping is agglomerative on token similarity rather than on a positional
 * "modifier" key. The positional approach looks simpler but is wrong in both
 * directions: it splits "running shoes for flat feet" from "best running shoes
 * flat feet" (same sub-topic, different word order) while merging "best
 * running shoes" with "trail running shoes" (different sub-topics that happen
 * to share their trailing tokens).
 *
 * The threshold is set just above the 0.5 that two three-token queries sharing
 * two tokens produce, so near-synonyms merge and genuinely distinct sub-topics
 * stay apart.
 */
const SPOKE_SIMILARITY_THRESHOLD = 0.55;

function buildSpokes(members: readonly QueryInsight[], index: InsightIndex): ClusterSpoke[] {
  // Seeding groups from the highest-impression query keeps the representative
  // query - and therefore the spoke's displayed topic - the dominant one.
  const ranked = sortByDesc(members, (query) => query.impressions);
  const groups: QueryInsight[][] = [];

  for (const query of ranked) {
    const match = groups.find((group) => {
      const head = group[0];
      return (
        head !== undefined && tokenSimilarity(query.query, head.query) >= SPOKE_SIMILARITY_THRESHOLD
      );
    });
    if (match) match.push(query);
    else groups.push([query]);
  }

  const spokes: ClusterSpoke[] = [];
  for (const group of groups) {
    const topic = group[0]?.query ?? '';
    if (!topic) continue;

    const queries = group.map((query) => query.query);
    // A page only "serves" a spoke if it is genuinely dedicated to it. A
    // general page that happens to rank 18th for a sub-topic does not own it.
    const candidateUrl = group.find((query) => query.bestPage)?.bestPage;
    const servedUrl =
      candidateUrl && isDedicatedPage(queries, candidateUrl, index) ? candidateUrl : undefined;

    spokes.push({
      topic: titleCase(topic),
      queries,
      url: servedUrl,
      impressions: sum(group.map((query) => query.impressions)),
      clicks: sum(group.map((query) => query.clicks)),
      position: aggregatePosition(group),
    });
  }

  return take(
    sortByDesc(spokes, (spoke) => spoke.impressions),
    12,
  );
}

/**
 * Does this URL actually own the sub-topic, or does it merely rank for it?
 *
 * This is the distinction that separates "improve the existing page" from
 * "there is no page for this". Two pieces of evidence count: the page's own
 * dominant query belongs to the spoke, or the URL slug names the sub-topic.
 */
function isDedicatedPage(
  spokeQueries: readonly string[],
  url: string,
  index: InsightIndex,
): boolean {
  const page = index.pagesByPath.get(url);
  if (!page) return false;

  const dominantQuery = page.topQueries[0]?.query;
  if (dominantQuery && spokeQueries.includes(dominantQuery)) return true;

  const slugTokens = new Set(stemAll(tokenize(url.replace(/[/_-]/g, ' '))));
  const topicTokens = stemAll(tokenize(spokeQueries[0] ?? ''));
  return topicTokens.length > 0 && topicTokens.every((token) => slugTokens.has(token));
}

/** The page that should act as the cluster hub: most clicks across the cluster. */
function findPillarUrl(members: readonly QueryInsight[], index: InsightIndex): string | undefined {
  const scores = new Map<string, number>();
  for (const query of members) {
    for (const page of query.pages) {
      scores.set(page.page, (scores.get(page.page) ?? 0) + page.clicks * 10 + page.impressions);
    }
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[0];
  return top && index.pagesByPath.has(top) ? top : top;
}

/**
 * Spokes with real demand that no page adequately serves.
 *
 * Two ways to qualify: no page ranks for it at all, or the best-ranking page
 * sits beyond position 20, which in practice means the topic has no home.
 */
function findGaps(spokes: readonly ClusterSpoke[], members: readonly QueryInsight[]): ClusterGap[] {
  const gaps: ClusterGap[] = [];

  for (const spoke of spokes) {
    // `spoke.url` is only set when a genuinely dedicated page exists, so an
    // undefined url already means "nothing owns this".
    if (spoke.url !== undefined || spoke.impressions < 100) continue;

    const related = members.filter((query) => spoke.queries.includes(query.query));
    const bestPosition =
      related.length > 0
        ? Math.min(...related.map((query) => query.position))
        : Number.POSITIVE_INFINITY;

    // A sub-topic already ranking top-10 off a general page rarely justifies a
    // new page; the honest advice there is to keep improving what exists.
    if (Number.isFinite(bestPosition) && bestPosition <= 10) continue;

    const ranksSomewhere = related.some((query) => query.bestPage !== undefined);
    gaps.push({
      topic: spoke.topic,
      queries: take(spoke.queries, 6),
      impressions: spoke.impressions,
      bestPosition: Number.isFinite(bestPosition) ? round(bestPosition, 1) : 0,
      reason: ranksSomewhere
        ? `A general page ranks at position ${round(bestPosition, 1)} for these queries, but no page on the site is dedicated to this sub-topic.`
        : 'No page on the site ranks for this sub-topic.',
    });
  }

  return take(
    sortByDesc(gaps, (gap) => gap.impressions),
    8,
  );
}

// ---------------------------------------------------------------------------
// Cannibalization
// ---------------------------------------------------------------------------

/**
 * Detect two or more URLs competing for the same query.
 *
 * The bar is deliberately high. Multiple URLs appearing for one query is
 * normal and usually harmless - Google picks one. It only matters when both
 * pages have meaningful impressions *and* both rank poorly enough that the
 * split is plausibly the cause.
 */
export function findCannibalization(
  queries: readonly QueryInsight[],
  index: InsightIndex,
  options: { minImpressions?: number } = {},
): CannibalizationSignal[] {
  const minImpressions = options.minImpressions ?? 100;
  const signals: CannibalizationSignal[] = [];

  for (const query of queries) {
    if (query.impressions < minImpressions || query.pages.length < 2) continue;

    const competing = query.pages.filter(
      (page) => page.impressions >= query.impressions * 0.15 && page.impressions >= 20,
    );
    if (competing.length < 2) continue;

    const urls: CannibalizationUrl[] = competing.map((page) => ({
      url: page.page,
      impressions: page.impressions,
      clicks: page.clicks,
      position: round(page.position, 1),
    }));

    const bestPosition = Math.min(...urls.map((url) => url.position));
    // If a page already ranks in the top 3, Google has clearly resolved the
    // ambiguity and there is nothing to fix.
    if (bestPosition <= 3) continue;

    signals.push({
      query: query.query,
      urls: sortByDesc(urls, (url) => url.impressions),
      severity: cannibalizationSeverity(query.impressions, bestPosition, urls.length),
      recommendation: buildCannibalizationRecommendation(urls, index),
    });
  }

  return take(
    sortByDesc(signals, (signal) => sum(signal.urls.map((url) => url.impressions))),
    10,
  );
}

function cannibalizationSeverity(
  impressions: number,
  bestPosition: number,
  urlCount: number,
): Priority {
  if (impressions >= 5_000 && bestPosition > 10) return 'high';
  if (impressions >= 1_000 || urlCount >= 3) return 'medium';
  return 'low';
}

/**
 * Recommend a resolution, naming the page that should win.
 *
 * The winner is the page with the most clicks - it has the strongest existing
 * signals - unless a page with meaningfully better conversion economics is in
 * contention, in which case commercial value takes precedence.
 */
function buildCannibalizationRecommendation(
  urls: readonly CannibalizationUrl[],
  index: InsightIndex,
): string {
  const ranked = sortByDesc(urls, (url) => {
    const page = index.pagesByPath.get(url.url);
    // Query-level performance dominates. Using a page's *total* revenue here
    // would hand every conflict to whichever page happens to earn the most
    // overall, even when it barely ranks for the query in question - so
    // commercial value enters only as a bounded tie-breaker.
    const commercialBonus = Math.min(page?.revenuePerSession ?? 0, 50) * 2;
    return url.clicks * 100 + url.impressions * 0.1 + commercialBonus;
  });

  const winner = ranked[0];
  const losers = ranked.slice(1);
  if (!winner) return 'Consolidate these pages onto a single canonical URL.';

  const loserList = losers.map((url) => pageLabel(url.url)).join(', ');
  return [
    `Consolidate on ${winner.url} (${winner.clicks} clicks, position ${winner.position}).`,
    `Fold the unique content from ${loserList} into it, then 301-redirect ${losers.length === 1 ? 'that URL' : 'those URLs'} to ${winner.url}.`,
    'If both pages must remain, differentiate their titles and H1s so they target clearly distinct intents, and cross-link them.',
  ].join(' ');
}
