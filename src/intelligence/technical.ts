/**
 * Skill 4 - Technical SEO audit.
 *
 * Any crawler can emit four hundred findings. That is not useful; it is a
 * denial-of-service attack on the reader's attention. The design constraint
 * here is that every issue must be worth someone's afternoon.
 *
 * Three rules enforce that:
 *
 *   1. Issues are grouped by *type*, not by URL. "Missing meta description on
 *      34 pages" is one ticket, not thirty-four.
 *   2. Severity is a function of organic traffic at risk. The same missing H1
 *      is critical on a page with 4,000 clicks and cosmetic on one with none.
 *   3. Every issue ships a developer ticket with acceptance criteria, so the
 *      output is work that can be assigned rather than a complaint.
 */

import type {
  CrawledPage,
  DevTicket,
  Evidence,
  Priority,
  TechnicalIssue,
  TechnicalIssueType,
} from '../core/types.js';
import { isSameOrigin, toPath } from '../core/urls.js';
import { formatCompact, groupBy, round, sortByDesc, stableId, sum, take } from '../core/util.js';
import type { InsightIndex, PageInsight } from '../data/insights.js';
import { assessPriority, inferEffort } from '../scoring/prioritization.js';

export interface TechnicalAuditOptions {
  readonly index: InsightIndex;
  readonly pages: readonly CrawledPage[];
  readonly now?: string;
  /** Total organic clicks in the period, used to scale severity. */
  readonly siteClicks?: number;
}

/** Title tag rendering limits, in characters. */
const TITLE_LIMITS = { min: 20, max: 60 } as const;

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function auditTechnical(options: TechnicalAuditOptions): TechnicalIssue[] {
  // Without crawl data there is nothing to audit. This guard matters: several
  // detectors read the insight index rather than the crawl, and with no crawl
  // every page has zero recorded inbound links - which would report the entire
  // site as orphaned. A confident wrong answer is worse than no answer.
  if (options.pages.length === 0) return [];

  const detectors = [
    detectRedirectChains,
    detectBrokenInternalLinks,
    detectCanonicalIssues,
    detectNoindexWithTraffic,
    detectTitleIssues,
    detectH1Issues,
    detectMetaDescriptionIssues,
    detectOrphanPages,
    detectMixedProtocol,
    detectThinContent,
    detectSlowPages,
  ];

  const issues = detectors.flatMap((detect) => detect(options));
  return sortByDesc(
    issues,
    (issue) => severityRank(issue.severity) * 1_000_000 + issue.trafficAtRisk,
  );
}

// ---------------------------------------------------------------------------
// Shared construction
// ---------------------------------------------------------------------------

interface IssueDraft {
  readonly type: TechnicalIssueType;
  readonly title: string;
  readonly urls: readonly string[];
  readonly evidence: readonly Evidence[];
  readonly impact: string;
  readonly recommendation: string;
  readonly problem: string;
  readonly expectedBehavior: string;
  readonly acceptanceCriteria: readonly string[];
  readonly baseSeverity: Priority;
  readonly effort?: 'metadata' | 'content-edit' | 'dev';
}

/**
 * Build a full issue from a draft, deriving severity from traffic at risk.
 *
 * The base severity expresses how bad the issue class is in principle; the
 * traffic flowing through the affected URLs decides whether it is urgent here.
 */
function buildIssue(draft: IssueDraft, options: TechnicalAuditOptions): TechnicalIssue {
  const { index } = options;
  const trafficAtRisk = sum(
    draft.urls.map((url) => index.pagesByPath.get(toPath(url))?.clicks ?? 0),
  );
  const siteClicks = options.siteClicks ?? sum(index.pages.map((page) => page.clicks));
  const severity = escalate(draft.baseSeverity, trafficAtRisk, siteClicks);

  const assessment = assessPriority({
    severity,
    trafficAtRisk,
    siteClicks,
    effort: inferEffort(draft.effort ?? 'dev'),
  });

  const id = stableId('tech', draft.type, draft.urls.slice(0, 3).join('|'));
  const ticket: DevTicket = {
    id: `SEO-${id.slice(-6).toUpperCase()}`,
    title: draft.title,
    severity,
    affectedUrls: take([...draft.urls], 50),
    problem: draft.problem,
    expectedBehavior: draft.expectedBehavior,
    evidence: draft.evidence,
    acceptanceCriteria: draft.acceptanceCriteria,
    estimatedEffort: assessment.effort,
  };

  return {
    id,
    type: draft.type,
    title: draft.title,
    severity,
    affectedUrls: take([...draft.urls], 50),
    evidence: draft.evidence,
    impact: draft.impact,
    recommendation: draft.recommendation,
    ticket,
    state: 'new',
    trafficAtRisk,
  };
}

/**
 * Raise severity when an issue sits on high-traffic pages.
 *
 * An issue touching more than a fifth of site traffic is critical regardless
 * of its class - that is a large share of the business exposed to one bug.
 */
function escalate(base: Priority, trafficAtRisk: number, siteClicks: number): Priority {
  if (siteClicks <= 0) return base;
  const share = trafficAtRisk / siteClicks;
  if (share >= 0.2 && base !== 'low') return 'critical';
  if (share >= 0.05) return base === 'low' ? 'medium' : base === 'medium' ? 'high' : base;
  if (share < 0.005 && trafficAtRisk < 10) {
    // Almost no traffic flows through these URLs; de-escalate one step.
    return base === 'critical' ? 'high' : base === 'high' ? 'medium' : 'low';
  }
  return base;
}

function severityRank(severity: Priority): number {
  return { critical: 4, high: 3, medium: 2, low: 1 }[severity];
}

function evidence(label: string, value: string | number): Evidence {
  return { label, value, source: 'crawler', confidence: 'observed' };
}

/** Pages worth auditing: successfully fetched HTML documents. */
function indexablePages(pages: readonly CrawledPage[]): CrawledPage[] {
  return pages.filter((page) => page.statusCode === 200);
}

// ---------------------------------------------------------------------------
// Detectors
// ---------------------------------------------------------------------------

function detectRedirectChains(options: TechnicalAuditOptions): TechnicalIssue[] {
  const chains = options.pages.filter((page) => (page.redirectChain?.length ?? 0) >= 2);
  const loops = options.pages.filter((page) => hasLoop(page.redirectChain ?? []));
  const issues: TechnicalIssue[] = [];

  if (loops.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'redirect-loop',
          title: `Redirect loop on ${loops.length} ${loops.length === 1 ? 'URL' : 'URLs'}`,
          urls: loops.map((page) => page.url),
          evidence: loops
            .slice(0, 5)
            .map((page) => evidence(page.url, describeChain(page.redirectChain ?? []))),
          impact:
            'A redirect loop makes the URL permanently unreachable. Googlebot abandons the request and drops the page from the index entirely.',
          recommendation:
            'Trace each loop and terminate it at a single canonical destination that returns 200.',
          problem:
            'These URLs redirect in a cycle that never resolves to a final destination, so neither users nor crawlers can reach the content.',
          expectedBehavior:
            'Each URL resolves to exactly one final destination returning HTTP 200 after at most one redirect.',
          acceptanceCriteria: [
            'Requesting each affected URL returns HTTP 200 after no more than one redirect hop.',
            'No affected URL appears more than once in its own redirect chain.',
            'Verified with `curl -IL <url>` for every URL listed on this ticket.',
          ],
          baseSeverity: 'critical',
        },
        options,
      ),
    );
  }

  const pureChains = chains.filter((page) => !hasLoop(page.redirectChain ?? []));
  if (pureChains.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'redirect-chain',
          title: `Redirect chains of 2+ hops on ${pureChains.length} ${pureChains.length === 1 ? 'URL' : 'URLs'}`,
          urls: pureChains.map((page) => page.url),
          evidence: pureChains
            .slice(0, 5)
            .map((page) => evidence(page.url, describeChain(page.redirectChain ?? []))),
          impact:
            'Every extra hop loses link equity and adds latency. Google follows a limited number of hops before giving up.',
          recommendation:
            'Collapse each chain so the first URL redirects straight to the final destination in one hop.',
          problem:
            'These URLs pass through two or more redirects before reaching their destination.',
          expectedBehavior:
            'Each source URL redirects directly to its final destination in a single 301.',
          acceptanceCriteria: [
            'Every affected URL reaches its destination in exactly one redirect.',
            'All redirects use 301 (permanent) rather than 302, unless the move is genuinely temporary.',
            'Internal links are updated to point at the final destination directly.',
          ],
          baseSeverity: 'medium',
          effort: 'dev',
        },
        options,
      ),
    );
  }

  return issues;
}

function hasLoop(chain: readonly { from: string; to: string }[]): boolean {
  const visited = new Set<string>();
  for (const hop of chain) {
    if (visited.has(hop.to)) return true;
    visited.add(hop.from);
  }
  return false;
}

function describeChain(chain: readonly { from: string; to: string; status: number }[]): string {
  return chain.map((hop) => `${hop.status} → ${toPath(hop.to)}`).join(' ');
}

/** Internal links pointing at URLs the crawl found broken. */
function detectBrokenInternalLinks(options: TechnicalAuditOptions): TechnicalIssue[] {
  const statusByPath = new Map(options.pages.map((page) => [toPath(page.url), page.statusCode]));
  const broken = new Map<string, Set<string>>();

  for (const page of options.pages) {
    for (const link of page.internalLinks) {
      const target = toPath(link.href);
      const status = statusByPath.get(target);
      if (status === undefined || status < 400) continue;
      const sources = broken.get(target);
      if (sources) sources.add(toPath(page.url));
      else broken.set(target, new Set([toPath(page.url)]));
    }
  }

  if (broken.size === 0) return [];

  const entries = [...broken.entries()];
  return [
    buildIssue(
      {
        type: 'broken-internal-link',
        title: `${entries.length} broken internal link ${entries.length === 1 ? 'target' : 'targets'}`,
        urls: entries.map(([target]) => target),
        evidence: entries
          .slice(0, 6)
          .map(([target, sources]) =>
            evidence(
              target,
              `HTTP ${statusByPath.get(target)}, linked from ${sources.size} ${sources.size === 1 ? 'page' : 'pages'}`,
            ),
          ),
        impact:
          'Broken internal links waste crawl budget, strand link equity, and send users to error pages.',
        recommendation:
          'Update or remove each broken link. Where the target moved, point the link at the new URL directly rather than relying on a redirect.',
        problem: 'Internal links point at URLs that return a 4xx or 5xx status.',
        expectedBehavior: 'Every internal link resolves to a URL returning HTTP 200.',
        acceptanceCriteria: [
          'No internal link on the site points at a URL returning 4xx or 5xx.',
          'Links to moved content point at the new URL directly, not through a redirect.',
          'A re-crawl reports zero broken internal link targets.',
        ],
        baseSeverity: 'high',
        effort: 'dev',
      },
      options,
    ),
  ];
}

function detectCanonicalIssues(options: TechnicalAuditOptions): TechnicalIssue[] {
  const pages = indexablePages(options.pages);
  const statusByPath = new Map(options.pages.map((page) => [toPath(page.url), page.statusCode]));
  const issues: TechnicalIssue[] = [];

  const missing = pages.filter((page) => !page.canonical);
  const mismatched = pages.filter((page) => {
    if (!page.canonical) return false;
    const canonicalPath = toPath(page.canonical);
    return canonicalPath !== toPath(page.url) && isSameOrigin(page.canonical, page.url);
  });
  const toBroken = pages.filter((page) => {
    if (!page.canonical) return false;
    const status = statusByPath.get(toPath(page.canonical));
    return status !== undefined && status >= 400;
  });

  if (missing.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'canonical-missing',
          title: `${missing.length} ${missing.length === 1 ? 'page has' : 'pages have'} no canonical tag`,
          urls: missing.map((page) => page.url),
          evidence: missing
            .slice(0, 5)
            .map((page) => evidence(toPath(page.url), 'no rel=canonical found')),
          impact:
            'Without a canonical, Google decides for itself which URL variant to index. Parameterised and duplicate URLs can then compete with the page they were meant to support.',
          recommendation: 'Add a self-referencing canonical tag to every indexable page.',
          problem: 'These pages do not declare a canonical URL.',
          expectedBehavior:
            'Every indexable page includes a self-referencing <link rel="canonical"> with an absolute URL.',
          acceptanceCriteria: [
            'Every affected page returns a rel=canonical tag in the initial HTML response.',
            "The canonical URL is absolute and matches the page's own preferred URL.",
            'The canonical URL returns HTTP 200.',
          ],
          baseSeverity: 'medium',
          effort: 'dev',
        },
        options,
      ),
    );
  }

  if (mismatched.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'canonical-mismatch',
          title: `${mismatched.length} ${mismatched.length === 1 ? 'page points' : 'pages point'} their canonical at a different URL`,
          urls: mismatched.map((page) => page.url),
          evidence: mismatched
            .slice(0, 5)
            .map((page) =>
              evidence(toPath(page.url), `canonical → ${toPath(page.canonical ?? '')}`),
            ),
          impact:
            'A cross-canonical tells Google to index a different URL instead. If unintended, the page is removed from search results while still being crawled — traffic disappears with no visible error.',
          recommendation:
            'Confirm each cross-canonical is deliberate. Where it is not, change it to a self-referencing canonical.',
          problem: 'These pages declare a canonical URL that differs from their own address.',
          expectedBehavior:
            'Canonical tags point at the page itself, unless the page is genuinely a duplicate of another.',
          acceptanceCriteria: [
            'Every unintentional cross-canonical is replaced with a self-referencing canonical.',
            'Intentional cross-canonicals are documented with the reason.',
            'Affected URLs are re-inspected in Search Console and report the expected canonical.',
          ],
          baseSeverity: 'high',
          effort: 'dev',
        },
        options,
      ),
    );
  }

  if (toBroken.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'canonical-non-indexable',
          title: `${toBroken.length} canonical ${toBroken.length === 1 ? 'tag points' : 'tags point'} at a broken URL`,
          urls: toBroken.map((page) => page.url),
          evidence: toBroken
            .slice(0, 5)
            .map((page) =>
              evidence(
                toPath(page.url),
                `canonical → ${toPath(page.canonical ?? '')} (HTTP ${statusByPath.get(toPath(page.canonical ?? ''))})`,
              ),
            ),
          impact:
            'A canonical pointing at a broken URL leaves the page with no valid indexing target, which usually removes it from the index.',
          recommendation: 'Repoint each canonical at a URL that returns HTTP 200.',
          problem: 'Canonical tags reference URLs that return an error status.',
          expectedBehavior: 'Every canonical target returns HTTP 200 and is itself indexable.',
          acceptanceCriteria: [
            'Every canonical target returns HTTP 200.',
            'No canonical target carries a noindex directive.',
          ],
          baseSeverity: 'critical',
          effort: 'dev',
        },
        options,
      ),
    );
  }

  return issues;
}

/** Pages carrying noindex that Search Console shows are earning clicks. */
function detectNoindexWithTraffic(options: TechnicalAuditOptions): TechnicalIssue[] {
  const affected = indexablePages(options.pages).filter((page) => {
    if (!page.robotsMeta?.includes('noindex')) return false;
    const insight = options.index.pagesByPath.get(toPath(page.url));
    return (insight?.impressions ?? 0) > 0;
  });

  if (affected.length === 0) return [];

  return [
    buildIssue(
      {
        type: 'noindex',
        title: `${affected.length} ${affected.length === 1 ? 'page carries' : 'pages carry'} noindex despite receiving search traffic`,
        urls: affected.map((page) => page.url),
        evidence: affected.slice(0, 5).map((page) => {
          const insight = options.index.pagesByPath.get(toPath(page.url));
          return evidence(
            toPath(page.url),
            `robots: ${page.robotsMeta}, ${formatCompact(insight?.impressions ?? 0)} impressions`,
          );
        }),
        impact:
          'These pages still appear in Search Console but will be dropped from the index at the next crawl, taking their traffic with them.',
        recommendation:
          'Remove the noindex directive from any page that should rank. If the directive is intentional, expect and plan for the traffic loss.',
        problem: 'Pages that receive organic impressions are marked noindex.',
        expectedBehavior: 'Pages intended to rank are indexable.',
        acceptanceCriteria: [
          'The noindex directive is removed from every page that should rank.',
          'Affected URLs are submitted for re-indexing in Search Console.',
          'Impressions recover within two weeks of the fix.',
        ],
        baseSeverity: 'critical',
        effort: 'dev',
      },
      options,
    ),
  ];
}

function detectTitleIssues(options: TechnicalAuditOptions): TechnicalIssue[] {
  const pages = indexablePages(options.pages);
  const issues: TechnicalIssue[] = [];

  const missing = pages.filter((page) => !page.title || page.title.trim() === '');
  if (missing.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'title-missing',
          title: `${missing.length} ${missing.length === 1 ? 'page is' : 'pages are'} missing a title tag`,
          urls: missing.map((page) => page.url),
          evidence: missing.slice(0, 5).map((page) => evidence(toPath(page.url), 'no <title>')),
          impact:
            'Without a title tag Google generates one from page content, which almost always ranks and converts worse than a written title.',
          recommendation: 'Write a unique, keyword-led title of 50-60 characters for each page.',
          problem: 'These pages have no title tag.',
          expectedBehavior: 'Every indexable page has a unique title between 20 and 60 characters.',
          acceptanceCriteria: [
            'Every affected page returns a non-empty <title> in the initial HTML.',
            'Titles are unique across the site.',
            'Titles are between 20 and 60 characters.',
          ],
          baseSeverity: 'high',
          effort: 'metadata',
        },
        options,
      ),
    );
  }

  const duplicates = findDuplicates(pages, (page) => page.title?.trim().toLowerCase());
  if (duplicates.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'title-duplicate',
          title: `${duplicates.length} duplicated title ${duplicates.length === 1 ? 'tag' : 'tags'}`,
          urls: duplicates.flatMap((group) => group.urls),
          evidence: duplicates
            .slice(0, 5)
            .map((group) => evidence(`"${group.value}"`, `used on ${group.urls.length} pages`)),
          impact:
            'Duplicate titles make pages look interchangeable to Google and suppress click-through, because the snippet does not describe the specific page.',
          recommendation: 'Give each page a title that describes what is unique about it.',
          problem: 'Multiple pages share an identical title tag.',
          expectedBehavior: 'Every indexable page has a distinct title.',
          acceptanceCriteria: [
            'No two indexable pages share a title tag.',
            'Each title reflects the specific content of its page.',
          ],
          baseSeverity: 'medium',
          effort: 'metadata',
        },
        options,
      ),
    );
  }

  const badLength = pages.filter((page) => {
    const length = page.title?.trim().length ?? 0;
    return length > 0 && (length < TITLE_LIMITS.min || length > TITLE_LIMITS.max);
  });
  if (badLength.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'title-length',
          title: `${badLength.length} title ${badLength.length === 1 ? 'tag is' : 'tags are'} outside the 20-60 character range`,
          urls: badLength.map((page) => page.url),
          evidence: badLength
            .slice(0, 5)
            .map((page) => evidence(toPath(page.url), `${page.title?.length ?? 0} characters`)),
          impact:
            'Titles beyond ~60 characters are truncated in results, so the differentiating words are never seen. Very short titles waste the strongest on-page ranking signal.',
          recommendation:
            'Rewrite titles to sit between 20 and 60 characters with the primary keyword first.',
          problem: 'Title tags are too long or too short to render well in search results.',
          expectedBehavior: 'Titles are between 20 and 60 characters.',
          acceptanceCriteria: [
            'Every title is between 20 and 60 characters.',
            'The primary keyword appears in the first 40 characters.',
          ],
          baseSeverity: 'low',
          effort: 'metadata',
        },
        options,
      ),
    );
  }

  return issues;
}

function detectH1Issues(options: TechnicalAuditOptions): TechnicalIssue[] {
  const pages = indexablePages(options.pages);
  const issues: TechnicalIssue[] = [];

  const missing = pages.filter((page) => page.h1.length === 0);
  if (missing.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'h1-missing',
          title: `${missing.length} ${missing.length === 1 ? 'page has' : 'pages have'} no H1`,
          urls: missing.map((page) => page.url),
          evidence: missing
            .slice(0, 5)
            .map((page) => evidence(toPath(page.url), 'no <h1> element')),
          impact:
            'The H1 is the strongest on-page signal of what a page is about, and it anchors the document outline for assistive technology.',
          recommendation:
            'Add exactly one descriptive H1 to each page, containing the primary keyword.',
          problem: 'These pages have no H1 heading.',
          expectedBehavior: 'Every page has exactly one H1 describing its subject.',
          acceptanceCriteria: [
            'Every affected page renders exactly one <h1>.',
            "The H1 contains the page's primary keyword.",
            'The H1 is visible, not hidden by CSS.',
          ],
          baseSeverity: 'medium',
          effort: 'content-edit',
        },
        options,
      ),
    );
  }

  const multiple = pages.filter((page) => page.h1.length > 1);
  if (multiple.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'h1-duplicate',
          title: `${multiple.length} ${multiple.length === 1 ? 'page has' : 'pages have'} multiple H1 elements`,
          urls: multiple.map((page) => page.url),
          evidence: multiple
            .slice(0, 5)
            .map((page) => evidence(toPath(page.url), `${page.h1.length} H1 elements`)),
          impact:
            "Multiple H1s dilute the page's topical signal and produce a confusing heading outline for screen readers.",
          recommendation: 'Keep one H1 and demote the rest to H2.',
          problem: 'Pages contain more than one H1 element.',
          expectedBehavior: 'Each page has exactly one H1.',
          acceptanceCriteria: [
            'Every affected page renders exactly one <h1>.',
            'Demoted headings use the correct level for their position in the outline.',
          ],
          baseSeverity: 'low',
          effort: 'content-edit',
        },
        options,
      ),
    );
  }

  return issues;
}

function detectMetaDescriptionIssues(options: TechnicalAuditOptions): TechnicalIssue[] {
  const pages = indexablePages(options.pages);
  const issues: TechnicalIssue[] = [];

  // Only flag pages that actually receive impressions - a missing description
  // on a page nobody sees in search results is not worth anyone's time.
  const missing = pages.filter((page) => {
    if (page.metaDescription && page.metaDescription.trim() !== '') return false;
    const insight = options.index.pagesByPath.get(toPath(page.url));
    return (insight?.impressions ?? 0) >= 100;
  });

  if (missing.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'meta-description-missing',
          title: `${missing.length} ${missing.length === 1 ? 'page with search impressions has' : 'pages with search impressions have'} no meta description`,
          urls: missing.map((page) => page.url),
          evidence: missing.slice(0, 5).map((page) => {
            const insight = options.index.pagesByPath.get(toPath(page.url));
            return evidence(
              toPath(page.url),
              `${formatCompact(insight?.impressions ?? 0)} impressions, no description`,
            );
          }),
          impact:
            'Google falls back to scraping body text for the snippet, which reliably under-performs a written description on click-through.',
          recommendation:
            'Write a 140-155 character description for each page that states the benefit and includes the primary keyword.',
          problem: 'Pages receiving search impressions have no meta description.',
          expectedBehavior:
            'Every page with search impressions has a unique 140-155 character description.',
          acceptanceCriteria: [
            'Every affected page returns a non-empty meta description.',
            'Descriptions are between 120 and 158 characters.',
            'Descriptions are unique across the site.',
          ],
          baseSeverity: 'low',
          effort: 'metadata',
        },
        options,
      ),
    );
  }

  const duplicates = findDuplicates(pages, (page) => page.metaDescription?.trim().toLowerCase());
  if (duplicates.length > 0) {
    issues.push(
      buildIssue(
        {
          type: 'meta-description-duplicate',
          title: `${duplicates.length} duplicated meta ${duplicates.length === 1 ? 'description' : 'descriptions'}`,
          urls: duplicates.flatMap((group) => group.urls),
          evidence: duplicates
            .slice(0, 5)
            .map((group) =>
              evidence(`"${group.value.slice(0, 60)}…"`, `used on ${group.urls.length} pages`),
            ),
          impact:
            'Identical snippets across results make every listing look the same and suppress click-through.',
          recommendation: 'Write a distinct description for each page.',
          problem: 'Multiple pages share an identical meta description.',
          expectedBehavior: 'Every page has a unique meta description.',
          acceptanceCriteria: ['No two indexable pages share a meta description.'],
          baseSeverity: 'low',
          effort: 'metadata',
        },
        options,
      ),
    );
  }

  return issues;
}

/**
 * Pages with search impressions that no other crawled page links to.
 *
 * Called "orphan-like" rather than "orphan" deliberately: the crawl is
 * bounded, so a page might be linked from somewhere not reached. The honest
 * framing keeps the finding useful without overclaiming.
 */
function detectOrphanPages(options: TechnicalAuditOptions): TechnicalIssue[] {
  const orphans = options.index.pages.filter(
    (page) =>
      page.impressions >= 100 &&
      page.internalLinksIn === 0 &&
      page.statusCode === 200 &&
      // The homepage is reachable by definition and is almost never linked
      // "upward" from within the site, so counting it as orphaned is a false
      // positive that also inflates the traffic-at-risk figure.
      page.path !== '/',
  );
  if (orphans.length === 0) return [];

  return [
    buildIssue(
      {
        type: 'orphan-page',
        title: `${orphans.length} orphan-like ${orphans.length === 1 ? 'page' : 'pages'} with search impressions`,
        urls: orphans.map((page) => page.path),
        evidence: orphans
          .slice(0, 6)
          .map((page) =>
            evidence(
              page.path,
              `${formatCompact(page.impressions)} impressions, no internal links found`,
            ),
          ),
        impact:
          'Pages with no internal links receive no link equity from the rest of the site and are crawled less often, so they rank below their potential.',
        recommendation:
          'Add contextual internal links from related, well-linked pages. See the internal linking recommendations for specific source pages and anchors.',
        problem:
          'These pages earn search impressions but the crawl found no internal links pointing at them.',
        expectedBehavior:
          'Every page that should rank has at least three contextual internal links pointing at it.',
        acceptanceCriteria: [
          'Each affected page has at least three internal links from topically related pages.',
          'Anchor text is descriptive and varied rather than exact-match repeated.',
          'A re-crawl confirms the links are present in the rendered HTML.',
        ],
        baseSeverity: 'medium',
        effort: 'content-edit',
      },
      options,
    ),
  ];
}

/** Internal links using http:// on a site served over https. */
function detectMixedProtocol(options: TechnicalAuditOptions): TechnicalIssue[] {
  const httpsPages = options.pages.filter((page) => page.url.startsWith('https://'));
  if (httpsPages.length === 0) return [];

  const affected = httpsPages.filter((page) =>
    page.internalLinks.some((link) => link.href.startsWith('http://')),
  );
  if (affected.length === 0) return [];

  return [
    buildIssue(
      {
        type: 'mixed-protocol',
        title: `${affected.length} ${affected.length === 1 ? 'page links' : 'pages link'} internally over http://`,
        urls: affected.map((page) => page.url),
        evidence: affected.slice(0, 5).map((page) => {
          const count = page.internalLinks.filter((link) => link.href.startsWith('http://')).length;
          return evidence(
            toPath(page.url),
            `${count} insecure internal ${count === 1 ? 'link' : 'links'}`,
          );
        }),
        impact:
          'Each http:// link forces an extra redirect hop and can trigger mixed-content warnings that undermine user trust.',
        recommendation: 'Rewrite internal links to use https:// or protocol-relative paths.',
        problem: 'Pages served over HTTPS contain internal links using the http:// scheme.',
        expectedBehavior: 'All internal links use https:// or root-relative paths.',
        acceptanceCriteria: [
          'No internal link uses the http:// scheme.',
          'A re-crawl reports zero insecure internal links.',
        ],
        baseSeverity: 'low',
        effort: 'dev',
      },
      options,
    ),
  ];
}

function detectThinContent(options: TechnicalAuditOptions): TechnicalIssue[] {
  const thin = options.pages.filter((page) => {
    if (page.statusCode !== 200 || page.wordCount === undefined) return false;
    const insight = options.index.pagesByPath.get(toPath(page.url));
    return page.wordCount < 300 && (insight?.impressions ?? 0) >= 100;
  });
  if (thin.length === 0) return [];

  return [
    buildIssue(
      {
        type: 'thin-content',
        title: `${thin.length} thin ${thin.length === 1 ? 'page' : 'pages'} receiving search impressions`,
        urls: thin.map((page) => page.url),
        evidence: thin.slice(0, 5).map((page) => {
          const insight = options.index.pagesByPath.get(toPath(page.url));
          return evidence(
            toPath(page.url),
            `${page.wordCount} words, ${formatCompact(insight?.impressions ?? 0)} impressions`,
          );
        }),
        impact:
          'Pages with very little content rarely satisfy the query fully, which caps their ranking and invites a competitor to displace them.',
        recommendation:
          'Expand each page to genuinely answer its target query, or consolidate it into a stronger page and redirect.',
        problem: 'Pages with fewer than 300 words are receiving meaningful search impressions.',
        expectedBehavior:
          'Pages targeting search traffic contain enough substance to fully answer the query.',
        acceptanceCriteria: [
          'Each affected page either covers its topic substantively or is merged into a stronger page.',
          'Merged pages 301-redirect to their replacement.',
        ],
        baseSeverity: 'medium',
        effort: 'content-edit',
      },
      options,
    ),
  ];
}

function detectSlowPages(options: TechnicalAuditOptions): TechnicalIssue[] {
  const slow = options.index.pages.filter((page) => {
    const record = page.performance;
    if (!record) return false;
    return (
      (record.lcpMs !== undefined && record.lcpMs > 4_000) ||
      (record.performanceScore !== undefined && record.performanceScore < 50)
    );
  });
  if (slow.length === 0) return [];

  return [
    buildIssue(
      {
        type: 'slow-page',
        title: `${slow.length} ${slow.length === 1 ? 'page fails' : 'pages fail'} Core Web Vitals thresholds`,
        urls: slow.map((page) => page.path),
        evidence: slow.slice(0, 5).map((page) => {
          const record = page.performance;
          const parts = [
            record?.lcpMs !== undefined ? `LCP ${round(record.lcpMs / 1000, 1)}s` : null,
            record?.performanceScore !== undefined ? `score ${record.performanceScore}` : null,
            record?.fieldData ? 'field data' : 'lab data',
          ].filter(Boolean);
          return {
            label: page.path,
            value: parts.join(', '),
            source: 'psi' as const,
            confidence: 'observed' as const,
          };
        }),
        impact:
          'Core Web Vitals are a confirmed ranking signal, and slow pages lose conversions independently of ranking.',
        recommendation:
          'Profile each page in PageSpeed Insights and address the largest contentful paint element first — usually an unoptimised hero image or render-blocking resource.',
        problem: 'Pages exceed the 4s LCP threshold or score below 50 on Lighthouse performance.',
        expectedBehavior:
          'Pages achieve LCP under 2.5s and a Lighthouse performance score above 70.',
        acceptanceCriteria: [
          'LCP is under 2.5 seconds on mobile field data.',
          'Lighthouse performance score is above 70.',
          'No render-blocking resources remain in the critical path.',
        ],
        baseSeverity: 'medium',
        effort: 'dev',
      },
      options,
    ),
  ];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface DuplicateGroup {
  readonly value: string;
  readonly urls: string[];
}

function findDuplicates(
  pages: readonly CrawledPage[],
  key: (page: CrawledPage) => string | undefined,
): DuplicateGroup[] {
  const withKey = pages
    .map((page) => ({ page, value: key(page) }))
    .filter((item): item is { page: CrawledPage; value: string } => Boolean(item.value));

  const groups = groupBy(withKey, (item) => item.value);
  const duplicates: DuplicateGroup[] = [];
  for (const [value, items] of groups) {
    if (items.length < 2) continue;
    duplicates.push({ value, urls: items.map((item) => item.page.url) });
  }
  return sortByDesc(duplicates, (group) => group.urls.length);
}

/** Expose a page's clicks for severity calculations in tests. */
export function trafficFor(page: PageInsight | undefined): number {
  return page?.clicks ?? 0;
}
