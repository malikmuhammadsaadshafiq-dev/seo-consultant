import { describe, expect, it } from 'vitest';
import { buildFixtureDataset, buildCrawlFixture, FIXTURE_ORIGIN } from '../fixtures/dataset.js';
import {
  buildInsightIndex,
  classifyIntent,
  estimateClickGain,
  expectedCtr,
} from '../../src/data/insights.js';
import {
  assessPriority,
  comparePriority,
  rankingProximityScore,
} from '../../src/scoring/prioritization.js';
import { computeHealthScore } from '../../src/scoring/health.js';
import {
  findCtrGaps,
  findPageTwoOpportunities,
  draftTitle,
  PAGE_TWO_RANGE,
} from '../../src/intelligence/page-two.js';
import { buildClusters } from '../../src/intelligence/clusters.js';
import { auditTechnical } from '../../src/intelligence/technical.js';
import {
  countOrphanLikePages,
  findInternalLinkOpportunities,
} from '../../src/intelligence/internal-links.js';
import { findSuspiciousDomains } from '../../src/intelligence/backlinks.js';
import type { BacklinkDataset } from '../../src/core/types.js';

const dataset = buildFixtureDataset();
const index = buildInsightIndex(dataset);

describe('insight index — the GSC/GA4 join', () => {
  it('joins search and analytics data on the canonical path', () => {
    const page = index.pagesByPath.get('/blog/best-running-shoes');
    expect(page).toBeDefined();
    // From Search Console.
    expect(page?.impressions).toBeGreaterThan(0);
    expect(page?.clicks).toBeGreaterThan(0);
    // From GA4 — proof the join landed.
    expect(page?.sessions).toBe(1180);
    expect(page?.revenue).toBe(4210);
  });

  it('computes per-page economics used by the prioritization engine', () => {
    const page = index.pagesByPath.get('/products/running-shoes');
    expect(page?.revenuePerSession).toBeCloseTo(18420 / 842, 3);
    expect(page?.conversionRate).toBeCloseTo(96 / 842, 3);
  });

  it('includes pages GA4 knows about that Search Console does not report', () => {
    // /blog/marathon-training has GA4 sessions but no GSC rows in the fixture.
    const page = index.pagesByPath.get('/blog/marathon-training');
    expect(page).toBeDefined();
    expect(page?.sessions).toBe(62);
    expect(page?.impressions).toBe(0);
  });

  it('attaches every ranking page to a query, exposing cannibalization', () => {
    const query = index.queriesByText.get('running shoe reviews');
    expect(query?.pages.length).toBe(3);
    expect(query?.bestPage).toBe('/blog/running-shoe-reviews');
  });

  it('counts inbound internal links from the crawl', () => {
    const orphan = index.pagesByPath.get('/blog/shoe-care');
    expect(orphan?.internalLinksIn).toBe(0);
    const linked = index.pagesByPath.get('/products/running-shoes');
    expect(linked?.internalLinksIn).toBeGreaterThan(0);
  });

  it('reports capability flags honestly', () => {
    expect(index.hasAnalytics).toBe(true);
    expect(index.hasCrawl).toBe(true);
    expect(index.hasRevenue).toBe(true);

    const withoutGa4 = buildInsightIndex(buildFixtureDataset({ withAnalytics: false }));
    expect(withoutGa4.hasAnalytics).toBe(false);
    expect(withoutGa4.hasRevenue).toBe(false);
    expect(withoutGa4.siteRevenuePerSession).toBe(0);
  });
});

describe('intent classification', () => {
  it('reads transactional intent ahead of commercial modifiers', () => {
    expect(classifyIntent('buy running shoes online')).toBe('transactional');
    // "best ... price" is transactional, not commercial.
    expect(classifyIntent('best running shoes price')).toBe('transactional');
    expect(classifyIntent('best running shoes')).toBe('commercial');
    expect(classifyIntent('how to clean running shoes')).toBe('informational');
    expect(classifyIntent('stride labs')).toBe('navigational');
  });
});

describe('CTR curve and click modelling', () => {
  it('decays monotonically with position', () => {
    expect(expectedCtr(1)).toBeGreaterThan(expectedCtr(2));
    expect(expectedCtr(5)).toBeGreaterThan(expectedCtr(10));
    expect(expectedCtr(10)).toBeGreaterThan(expectedCtr(20));
    expect(expectedCtr(20)).toBeGreaterThan(expectedCtr(50));
    expect(expectedCtr(50)).toBeGreaterThan(0);
  });

  it('interpolates between whole positions', () => {
    const between = expectedCtr(12.5);
    expect(between).toBeLessThan(expectedCtr(12));
    expect(between).toBeGreaterThan(expectedCtr(13));
  });

  it('scales projected clicks to a month from the collection period', () => {
    const weekly = estimateClickGain({
      impressions: 10_000,
      currentPosition: 15,
      targetPosition: 5,
      currentClicks: 50,
      periodDays: 7,
    });
    const monthly = estimateClickGain({
      impressions: 10_000,
      currentPosition: 15,
      targetPosition: 5,
      currentClicks: 50,
      periodDays: 30,
    });
    // The same weekly impressions represent ~4x the monthly opportunity.
    expect(weekly).toBeGreaterThan(monthly * 3);
  });

  it('never projects a negative gain', () => {
    const gain = estimateClickGain({
      impressions: 100,
      currentPosition: 1,
      targetPosition: 20,
      currentClicks: 90,
      periodDays: 7,
    });
    expect(gain).toBe(0);
  });
});

describe('prioritization engine', () => {
  it('peaks ranking proximity in the page-2 band', () => {
    const pageTwo = rankingProximityScore(12);
    expect(pageTwo).toBeGreaterThan(rankingProximityScore(2));
    expect(pageTwo).toBeGreaterThan(rankingProximityScore(45));
  });

  it('ranks a large commercial opportunity above a small informational one', () => {
    const big = assessPriority({
      impressions: 38_000,
      position: 12.4,
      intent: 'commercial',
      estimatedMonthlyRevenue: 2_400,
      conversionRate: 0.031,
      effort: 'medium',
    });
    const small = assessPriority({
      impressions: 300,
      position: 34,
      intent: 'informational',
      effort: 'high',
    });
    expect(big.score).toBeGreaterThan(small.score);
    expect(comparePriority(big, small)).toBeLessThan(0);
  });

  it('does not penalise sites that have no GA4 for missing revenue factors', () => {
    const withRevenue = assessPriority({
      impressions: 10_000,
      position: 12,
      intent: 'commercial',
      estimatedMonthlyRevenue: 900,
      effort: 'medium',
    });
    const withoutRevenue = assessPriority({
      impressions: 10_000,
      position: 12,
      intent: 'commercial',
      effort: 'medium',
    });
    // Absent factors are omitted and the weights renormalized, so the score
    // stays in a comparable band rather than collapsing.
    expect(withoutRevenue.score).toBeGreaterThan(withRevenue.score * 0.75);
    expect(withoutRevenue.factors.some((f) => f.name === 'Revenue value')).toBe(false);
  });

  it('rewards lower effort when value is otherwise equal', () => {
    const base = { impressions: 5_000, position: 12, intent: 'commercial' as const };
    const trivial = assessPriority({ ...base, effort: 'trivial' });
    const high = assessPriority({ ...base, effort: 'high' });
    expect(trivial.score).toBeGreaterThan(high.score);
  });

  it('reserves critical for issues actively costing existing traffic', () => {
    const noTraffic = assessPriority({ severity: 'critical', trafficAtRisk: 0, effort: 'low' });
    const withTraffic = assessPriority({
      severity: 'critical',
      trafficAtRisk: 4_000,
      siteClicks: 10_000,
      effort: 'low',
    });
    expect(noTraffic.priority).not.toBe('critical');
    expect(withTraffic.priority).toBe('critical');
  });

  it('explains itself from the factors that actually drove the score', () => {
    const assessment = assessPriority({
      impressions: 38_000,
      position: 12.4,
      intent: 'commercial',
      effort: 'medium',
    });
    expect(assessment.rationale).toContain('38K impressions');
    expect(assessment.rationale).toMatch(/page 2/);
    expect(assessment.factors.length).toBeGreaterThan(2);
    // Every factor carries a weight, so the arithmetic is auditable.
    for (const factor of assessment.factors) {
      expect(factor.weight).toBeGreaterThan(0);
      expect(factor.explanation.length).toBeGreaterThan(0);
    }
  });
});

describe('page-2 and CTR opportunities', () => {
  const pageTwo = findPageTwoOpportunities({ index, periodDays: 7, minImpressions: 50 });

  it('finds the flagship page-2 keyword and attaches the right page', () => {
    const flagship = pageTwo.find((item) => item.query === 'best running shoes');
    expect(flagship).toBeDefined();
    expect(flagship?.url).toBe('/blog/best-running-shoes');
    expect(flagship?.priority.priority).toBe('high');
  });

  it('only returns keywords inside the page-2 band', () => {
    for (const opportunity of pageTwo) {
      const position = Number(
        opportunity.evidence.find((item) => item.label === 'Average position')?.value,
      );
      expect(position).toBeGreaterThanOrEqual(PAGE_TWO_RANGE.min);
      expect(position).toBeLessThanOrEqual(PAGE_TWO_RANGE.max);
    }
  });

  it('always ships a page optimization, never a bare finding', () => {
    for (const opportunity of pageTwo) {
      expect(opportunity.action.type).toBe('page-optimization');
      if (opportunity.action.type === 'page-optimization') {
        expect(opportunity.action.optimization.suggestedTitle.length).toBeGreaterThan(0);
        expect(opportunity.action.optimization.suggestedH1.length).toBeGreaterThan(0);
        expect(opportunity.action.optimization.suggestedMetaDescription.length).toBeGreaterThan(0);
      }
    }
  });

  it('labels modeled projections distinctly from observed metrics', () => {
    const flagship = pageTwo.find((item) => item.query === 'best running shoes');
    const impressions = flagship?.evidence.find((item) => item.label === 'Impressions');
    const modeled = flagship?.evidence.find((item) => item.confidence === 'modeled');
    expect(impressions?.confidence).toBe('observed');
    expect(modeled).toBeDefined();
  });

  it('detects a CTR gap where ranking is good but clicks are not', () => {
    const gaps = findCtrGaps({ index, periodDays: 7, minImpressions: 50 });
    const gap = gaps.find((item) => item.query === 'running shoes for beginners');
    expect(gap).toBeDefined();
    // Position 4.2 with 12,800 impressions should earn far more than 91 clicks.
    expect(gap?.priority.effort).toBe('trivial');
  });

  it('keeps drafted titles within the render budget', () => {
    expect(draftTitle('best running shoes', 'commercial').length).toBeLessThanOrEqual(60);
    const longQuery = 'the absolute best running shoes for marathon training in cold weather';
    expect(draftTitle(longQuery, 'informational').length).toBeLessThanOrEqual(60);
  });

  it('respects the minimum impressions threshold', () => {
    const strict = findPageTwoOpportunities({ index, periodDays: 7, minImpressions: 20_000 });
    expect(strict.length).toBeLessThan(pageTwo.length);
  });
});

describe('topic clusters', () => {
  const clusters = buildClusters({ index, minImpressions: 20 });

  it("builds clusters from the site's own queries", () => {
    expect(clusters.length).toBeGreaterThan(0);
    const running = clusters.find((cluster) => cluster.pillar.toLowerCase().includes('running'));
    expect(running).toBeDefined();
    expect(running?.spokes.length).toBeGreaterThan(1);
  });

  it('identifies a real content gap with demand and no owning page', () => {
    const gaps = clusters.flatMap((cluster) => cluster.gaps);
    const flatFeet = gaps.find((gap) => gap.topic.toLowerCase().includes('flat feet'));
    expect(flatFeet).toBeDefined();
    expect(flatFeet?.impressions).toBeGreaterThan(1_000);
  });

  it('detects the three-way cannibalization conflict', () => {
    const signals = clusters.flatMap((cluster) => cluster.cannibalization);
    const conflict = signals.find((signal) => signal.query === 'running shoe reviews');
    expect(conflict).toBeDefined();
    expect(conflict?.urls.length).toBe(3);
    // The recommendation must name the winning URL, not just describe the problem.
    expect(conflict?.recommendation).toContain('/blog/running-shoe-reviews');
    expect(conflict?.recommendation).toMatch(/301|redirect/i);
  });

  it('does not flag a query that already ranks in the top 3', () => {
    const signals = clusters.flatMap((cluster) => cluster.cannibalization);
    expect(signals.some((signal) => signal.query === 'buy running shoes online')).toBe(false);
  });
});

describe('technical audit', () => {
  const issues = auditTechnical({
    index,
    pages: dataset.crawl?.pages ?? [],
    siteClicks: dataset.search.totals.clicks,
  });

  it('finds the planted faults', () => {
    const types = new Set(issues.map((issue) => issue.type));
    expect(types.has('canonical-mismatch')).toBe(true);
    expect(types.has('broken-internal-link')).toBe(true);
    expect(types.has('h1-duplicate')).toBe(true);
    expect(types.has('title-duplicate')).toBe(true);
    expect(types.has('redirect-chain')).toBe(true);
    expect(types.has('orphan-page')).toBe(true);
  });

  it('groups by issue type rather than emitting one finding per URL', () => {
    const canonical = issues.filter((issue) => issue.type === 'canonical-missing');
    expect(canonical.length).toBeLessThanOrEqual(1);
  });

  it('ships a developer ticket with acceptance criteria for every issue', () => {
    for (const issue of issues) {
      expect(issue.ticket.id).toMatch(/^SEO-[A-Z0-9]{6}$/);
      expect(issue.ticket.acceptanceCriteria.length).toBeGreaterThan(0);
      expect(issue.ticket.problem.length).toBeGreaterThan(0);
      expect(issue.ticket.expectedBehavior.length).toBeGreaterThan(0);
    }
  });

  it('orders issues by severity then traffic at risk', () => {
    const rank = { critical: 4, high: 3, medium: 2, low: 1 };
    for (let i = 1; i < issues.length; i += 1) {
      const previous = issues[i - 1]!;
      const current = issues[i]!;
      expect(rank[previous.severity]).toBeGreaterThanOrEqual(rank[current.severity]);
    }
  });

  it('escalates severity when a large share of traffic is affected', () => {
    // The cross-canonical sits on a page with meaningful traffic, so it must
    // not be reported as a cosmetic issue.
    const canonical = issues.find((issue) => issue.type === 'canonical-mismatch');
    expect(canonical).toBeDefined();
    expect(['critical', 'high', 'medium']).toContain(canonical?.severity);
    expect(canonical?.trafficAtRisk).toBeGreaterThan(0);
  });

  it('returns nothing when there is no crawl data', () => {
    expect(auditTechnical({ index, pages: [], siteClicks: 100 })).toEqual([]);
  });

  it('ignores low-value pages for meta description warnings', () => {
    // Only pages with real impressions should be flagged.
    const missing = auditTechnical({
      index,
      pages: buildCrawlFixture().pages,
      siteClicks: dataset.search.totals.clicks,
    }).find((issue) => issue.type === 'meta-description-missing');
    if (missing) {
      for (const url of missing.affectedUrls) {
        const page = index.pagesByPath.get(url.replace(FIXTURE_ORIGIN, ''));
        expect(page?.impressions ?? 0).toBeGreaterThanOrEqual(100);
      }
    }
  });
});

describe('internal linking', () => {
  const links = findInternalLinkOpportunities({
    index,
    crawledPages: dataset.crawl?.pages ?? [],
  });

  it('proposes links into commercial pages that lack them', () => {
    expect(links.length).toBeGreaterThan(0);
    const toTrailRunners = links.filter((link) => link.targetUrl === '/products/trail-runners');
    expect(toTrailRunners.length).toBeGreaterThan(0);
  });

  it('never proposes a link that already exists', () => {
    const existing = new Set<string>();
    for (const page of dataset.crawl?.pages ?? []) {
      for (const outbound of page.internalLinks) {
        existing.add(
          `${page.url.replace(FIXTURE_ORIGIN, '')}→${outbound.href.replace(FIXTURE_ORIGIN, '')}`,
        );
      }
    }
    for (const link of links) {
      expect(existing.has(`${link.sourceUrl}→${link.targetUrl}`)).toBe(false);
    }
  });

  it('never proposes a self-link', () => {
    for (const link of links) {
      expect(link.sourceUrl).not.toBe(link.targetUrl);
    }
  });

  it('varies anchor text for the same target', () => {
    const byTarget = new Map<string, string[]>();
    for (const link of links) {
      const anchors = byTarget.get(link.targetUrl) ?? [];
      anchors.push(link.anchorText.toLowerCase());
      byTarget.set(link.targetUrl, anchors);
    }
    for (const [, anchors] of byTarget) {
      if (anchors.length > 1) {
        expect(new Set(anchors).size).toBeGreaterThan(1);
      }
    }
  });

  it('gives a placement, not just a source and target pair', () => {
    for (const link of links) {
      expect(link.placement.length).toBeGreaterThan(20);
      expect(link.reason.length).toBeGreaterThan(20);
    }
  });

  it('counts orphan-like pages', () => {
    expect(countOrphanLikePages(index)).toBeGreaterThan(0);
  });
});

describe('health score', () => {
  const issues = auditTechnical({
    index,
    pages: dataset.crawl?.pages ?? [],
    siteClicks: dataset.search.totals.clicks,
  });

  const health = computeHealthScore({
    index,
    technicalIssues: issues,
    cannibalizationCount: 1,
    contentGapCount: 3,
    orphanCount: 1,
    hasCrawl: true,
    hasPerformance: false,
  });

  it('produces a bounded score with a grade', () => {
    expect(health.score).toBeGreaterThanOrEqual(0);
    expect(health.score).toBeLessThanOrEqual(100);
    expect(['excellent', 'good', 'fair', 'poor']).toContain(health.grade);
  });

  it('explains every category and cites its inputs', () => {
    for (const category of health.categories) {
      expect(category.explanation.length).toBeGreaterThan(10);
      if (category.measured) {
        expect(category.inputs.length).toBeGreaterThan(0);
      }
    }
  });

  it('redistributes weight away from unmeasured categories', () => {
    const measured = health.categories.filter((category) => category.measured);
    const totalWeight = measured.reduce((acc, category) => acc + category.weight, 0);
    expect(totalWeight).toBeCloseTo(1, 2);
    // Performance was not collected, so it must carry no weight.
    const performance = health.categories.find((category) => category.id === 'performance');
    expect(performance?.measured).toBe(false);
    expect(performance?.weight).toBe(0);
  });

  it('does not punish a site for lacking an optional data source', () => {
    const withoutCrawl = computeHealthScore({
      index: buildInsightIndex(buildFixtureDataset({ withCrawl: false })),
      technicalIssues: [],
      cannibalizationCount: 1,
      contentGapCount: 3,
      orphanCount: 0,
      hasCrawl: false,
      hasPerformance: false,
    });
    const measured = withoutCrawl.categories.filter((category) => category.measured);
    expect(measured.reduce((acc, category) => acc + category.weight, 0)).toBeCloseTo(1, 2);
    expect(withoutCrawl.score).toBeGreaterThan(0);
  });

  it('falls when more high-severity issues exist', () => {
    const clean = computeHealthScore({
      index,
      technicalIssues: [],
      cannibalizationCount: 0,
      contentGapCount: 0,
      orphanCount: 0,
      hasCrawl: true,
      hasPerformance: false,
    });
    expect(clean.score).toBeGreaterThan(health.score);
  });
});

describe('backlink suspicion', () => {
  const collectedAt = '2025-03-10T00:00:00.000Z';
  const provenance = { source: 'backlinks' as const, confidence: 'observed' as const, collectedAt };

  it('does not flag a domain on low authority alone', () => {
    const dataset: BacklinkDataset = {
      collectedAt,
      provider: 'test',
      referringDomains: 1,
      totalBacklinks: 1,
      records: [
        {
          sourceUrl: 'https://smallblog.com/post',
          sourceDomain: 'smallblog.com',
          targetUrl: 'https://example.com/',
          anchor: 'a useful guide',
          domainRating: 3,
          provenance,
        },
      ],
    };
    expect(findSuspiciousDomains(dataset)).toEqual([]);
  });

  it('flags a domain only when several independent signals agree', () => {
    const records = Array.from({ length: 25 }, (_, i) => ({
      sourceUrl: `https://link-farm.xyz/page-${i}`,
      sourceDomain: 'link-farm.xyz',
      targetUrl: 'https://example.com/',
      anchor: 'buy cheap casino shoes',
      domainRating: 2,
      provenance,
    }));

    const suspicious = findSuspiciousDomains({
      collectedAt,
      provider: 'test',
      referringDomains: 1,
      totalBacklinks: records.length,
      records,
    });

    expect(suspicious.length).toBe(1);
    expect(suspicious[0]?.signals.length).toBeGreaterThanOrEqual(2);
    // Even at high confidence, the advice is to review — never auto-disavow.
    expect(suspicious[0]?.recommendation).toMatch(/review|monitor/i);
  });
});

describe('drafted copy quality', () => {
  it('does not append a second year to a query that already names one', () => {
    const title = draftTitle('best running shoes 2025', 'commercial');
    const years = title.match(/\b(19|20)\d{2}\b/g) ?? [];
    expect(years.length).toBe(1);
    expect(years[0]).toBe('2025');
  });

  it('still adds a freshness signal when the query has no year', () => {
    expect(draftTitle('best running shoes', 'commercial')).toMatch(/\b20\d{2}\b/);
  });
});

describe('orphan detection excludes the homepage', () => {
  it('never reports the root URL as orphaned', () => {
    const issues = auditTechnical({
      index,
      pages: dataset.crawl?.pages ?? [],
      siteClicks: dataset.search.totals.clicks,
    });
    const orphans = issues.find((issue) => issue.type === 'orphan-page');
    expect(orphans?.affectedUrls ?? []).not.toContain('/');
  });
});
