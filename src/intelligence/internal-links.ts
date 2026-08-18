/**
 * Skill 5 - Internal linking engine.
 *
 * The job is to route authority from pages that earn attention to pages that
 * earn money, and to do it in a way an editor would actually accept.
 *
 * Relevance is established from data rather than guessed: a link is proposed
 * only when the source page already ranks for queries that overlap what the
 * target page ranks for. That shared query footprint is Google's own evidence
 * that the two pages are topically related, which makes the link contextual by
 * construction instead of by hope.
 *
 * Three constraints keep the output usable:
 *   - Anchors are varied. Repeating one exact-match phrase across thirty pages
 *     is a recognisable footprint and reads badly to humans.
 *   - Existing links are never re-proposed.
 *   - Each source page is capped, so no page becomes a link farm.
 */

import type { CrawledPage, InternalLinkRecommendation, Priority } from '../core/types.js';
import { pageLabel, toPath } from '../core/urls.js';
import { formatCompact, sortByDesc, stemAll, take, tokenize, titleCase } from '../core/util.js';
import type { InsightIndex, PageInsight } from '../data/insights.js';

export interface InternalLinkOptions {
  readonly index: InsightIndex;
  readonly crawledPages: readonly CrawledPage[];
  /** Maximum recommendations to return overall. */
  readonly limit?: number;
  /** Maximum new links proposed per source page. */
  readonly maxPerSource?: number;
}

/** Minimum shared-query overlap for two pages to count as topically related. */
const MIN_TOPIC_OVERLAP = 0.12;
/** Commercial pages with at least this many inbound links are already served. */
const WELL_LINKED_THRESHOLD = 5;

export function findInternalLinkOpportunities(
  options: InternalLinkOptions,
): InternalLinkRecommendation[] {
  const { index } = options;
  const existing = buildExistingLinkSet(options.crawledPages);

  const targets = selectTargets(index);
  const sources = selectSources(index);
  if (targets.length === 0 || sources.length === 0) return [];

  const recommendations: InternalLinkRecommendation[] = [];
  const perSource = new Map<string, number>();
  const maxPerSource = options.maxPerSource ?? 3;

  for (const target of targets) {
    const targetTokens = topicTokens(target);
    if (targetTokens.size === 0) continue;

    const candidates = sources
      .filter((source) => source.path !== target.path)
      .filter((source) => !existing.has(`${source.path}→${target.path}`))
      .map((source) => ({ source, overlap: topicOverlap(topicTokens(source), targetTokens) }))
      .filter((candidate) => candidate.overlap >= MIN_TOPIC_OVERLAP);

    // Prefer sources with real traffic: a link from a page nobody visits and
    // Google rarely crawls passes very little of anything.
    const ranked = sortByDesc(
      candidates,
      (candidate) => candidate.overlap * 100 + Math.log10(1 + candidate.source.clicks) * 10,
    );

    // Never propose more links to one target than we have distinct anchors
    // for. Three links carrying identical anchor text is precisely the
    // footprint this engine exists to avoid, so the cap is a quality gate
    // rather than an arbitrary limit.
    const maxForTarget = Math.min(3, Math.max(1, anchorCandidates(target).length));

    let addedForTarget = 0;
    for (const candidate of ranked) {
      if (addedForTarget >= maxForTarget) break;
      const used = perSource.get(candidate.source.path) ?? 0;
      if (used >= maxPerSource) continue;

      recommendations.push(
        buildRecommendation(candidate.source, target, candidate.overlap, index, recommendations),
      );
      perSource.set(candidate.source.path, used + 1);
      addedForTarget += 1;
    }
  }

  return take(
    sortByDesc(recommendations, (recommendation) => priorityWeight(recommendation.priority)),
    options.limit ?? 30,
  );
}

// ---------------------------------------------------------------------------
// Target and source selection
// ---------------------------------------------------------------------------

/**
 * Pages that should receive links.
 *
 * Commercial pages first, then any page that converts well or ranks just off
 * page one - both are cases where a little more authority changes the outcome.
 */
function selectTargets(index: InsightIndex): PageInsight[] {
  const candidates = index.pages.filter((page) => {
    if (page.statusCode !== undefined && page.statusCode !== 200) return false;
    // The homepage already receives every navigational link on the site.
    if (page.path === '/') return false;
    if (page.internalLinksIn >= WELL_LINKED_THRESHOLD) return false;
    if (page.role === 'commercial') return true;
    if ((page.conversions ?? 0) > 0) return true;
    return page.position > 8 && page.position <= 25 && page.impressions >= 200;
  });

  return sortByDesc(
    candidates,
    (page) =>
      (page.revenue ?? 0) * 20 +
      (page.conversions ?? 0) * 50 +
      page.clicks * 2 +
      (page.role === 'commercial' ? 500 : 0) -
      page.internalLinksIn * 40,
  ).slice(0, 25);
}

/** Pages that can afford to give a link: informational pages with traffic. */
function selectSources(index: InsightIndex): PageInsight[] {
  return index.pages.filter(
    (page) =>
      (page.statusCode === undefined || page.statusCode === 200) &&
      (page.role === 'informational' || page.role === 'unknown') &&
      (page.clicks > 0 || page.impressions >= 100),
  );
}

// ---------------------------------------------------------------------------
// Topical relatedness
// ---------------------------------------------------------------------------

/**
 * The vocabulary Google associates with a page.
 *
 * Built from the queries the page actually ranks for, weighted by nothing more
 * complex than presence - this is a relatedness test, not a ranking model.
 * Falls back to the URL and title when a page has no query data.
 */
function topicTokens(page: PageInsight): Set<string> {
  const tokens = new Set<string>();
  for (const record of page.topQueries.slice(0, 15)) {
    for (const token of stemAll(tokenize(record.query))) tokens.add(token);
  }
  if (tokens.size === 0) {
    for (const token of stemAll(tokenize(page.title ?? ''))) tokens.add(token);
    for (const token of stemAll(tokenize(page.path.replace(/[/-]/g, ' ')))) tokens.add(token);
  }
  return tokens;
}

/** Jaccard overlap between two token sets. */
function topicOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

/** Every link that already exists, as `source→target` keys. */
function buildExistingLinkSet(pages: readonly CrawledPage[]): Set<string> {
  const links = new Set<string>();
  for (const page of pages) {
    const source = toPath(page.url);
    for (const link of page.internalLinks) {
      links.add(`${source}→${toPath(link.href)}`);
    }
  }
  return links;
}

// ---------------------------------------------------------------------------
// Recommendation construction
// ---------------------------------------------------------------------------

function buildRecommendation(
  source: PageInsight,
  target: PageInsight,
  overlap: number,
  index: InsightIndex,
  existing: readonly InternalLinkRecommendation[],
): InternalLinkRecommendation {
  const anchor = chooseAnchor(target, existing);

  const reasonParts: string[] = [
    `${pageLabel(source.path)} and ${pageLabel(target.path)} share ${Math.round(overlap * 100)}% of their ranking vocabulary, so the link is contextually natural.`,
  ];
  if (target.revenue && target.revenue > 0) {
    reasonParts.push(
      `The target earned ${formatCompact(target.revenue)} ${index.currency} from organic traffic this period.`,
    );
  } else if (target.conversions && target.conversions > 0) {
    reasonParts.push(
      `The target produced ${formatCompact(target.conversions)} conversions this period.`,
    );
  }
  if (target.internalLinksIn === 0) {
    reasonParts.push('The target currently has no internal links pointing at it.');
  } else {
    reasonParts.push(
      `The target has only ${target.internalLinksIn} inbound internal ${target.internalLinksIn === 1 ? 'link' : 'links'}.`,
    );
  }

  return {
    sourceUrl: source.path,
    targetUrl: target.path,
    anchorText: anchor,
    placement: choosePlacement(source, target),
    reason: reasonParts.join(' '),
    priority: assignPriority(target, overlap),
  };
}

/**
 * The distinct anchor phrases available for a target, best first.
 *
 * Real ranking queries come first - that is the language searchers actually
 * use - followed by the page's own headings and finally its URL label.
 * De-duplicated case-insensitively, because "Trail Runners" and "trail
 * runners" are the same anchor to a reader and to a search engine.
 */
function anchorCandidates(target: PageInsight): string[] {
  const raw = [
    ...target.topQueries.slice(0, 8).map((record) => record.query),
    target.h1,
    target.title,
    pageLabel(target.path),
  ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const value of raw) {
    const normalized = value.trim();
    // Anchors longer than about six words read as a sentence, not a link.
    if (normalized.split(/\s+/).length > 6) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(normalized === key ? normalized : titleCase(normalized));
  }
  return candidates;
}

/**
 * Choose anchor text, avoiding repetition.
 *
 * Rotating through distinct phrases is not cosmetic: the same exact-match
 * anchor repeated across many pages is a recognisable manipulation footprint,
 * and it reads badly to humans. Callers cap the number of links per target to
 * the number of distinct anchors available, so this never has to fall back to
 * repeating one.
 */
function chooseAnchor(
  target: PageInsight,
  existing: readonly InternalLinkRecommendation[],
): string {
  const used = new Set(
    existing
      .filter((recommendation) => recommendation.targetUrl === target.path)
      .map((recommendation) => recommendation.anchorText.toLowerCase()),
  );

  const unused = anchorCandidates(target).find((candidate) => !used.has(candidate.toLowerCase()));
  return unused ?? pageLabel(target.path);
}

function choosePlacement(source: PageInsight, target: PageInsight): string {
  if (target.role === 'commercial') {
    return `In the body of ${pageLabel(source.path)}, at the first point where the reader would plausibly want to act — not in a footer or sidebar, which carry far less weight.`;
  }
  return `Within the main content of ${pageLabel(source.path)}, in the section that discusses this sub-topic.`;
}

function assignPriority(target: PageInsight, overlap: number): Priority {
  const hasValue = (target.revenue ?? 0) > 0 || (target.conversions ?? 0) > 0;
  if (hasValue && target.internalLinksIn === 0) return 'high';
  if (hasValue && overlap >= 0.25) return 'high';
  if (target.role === 'commercial' && target.internalLinksIn <= 2) return 'medium';
  if (overlap >= 0.3) return 'medium';
  return 'low';
}

function priorityWeight(priority: Priority): number {
  return { critical: 4, high: 3, medium: 2, low: 1 }[priority];
}

/**
 * Count pages the crawl found no inbound links for, restricted to pages that
 * actually receive impressions. Feeds the internal-linking health category.
 */
export function countOrphanLikePages(index: InsightIndex): number {
  return index.pages.filter(
    (page) =>
      page.impressions >= 100 &&
      page.internalLinksIn === 0 &&
      (page.statusCode === undefined || page.statusCode === 200),
  ).length;
}
