/**
 * Skill 6 - Backlink intelligence.
 *
 * Optional by design. When no provider is connected this module is not called
 * at all and the capability layer reports the gap honestly. There is no
 * fallback that estimates, models or otherwise invents link data - a made-up
 * backlink profile is worse than none, because it looks actionable.
 *
 * On toxicity: the brief is explicit, and it is correct. A low domain rating
 * is not evidence of a bad link. Most legitimate small sites have low DR, and
 * disavowing them is actively harmful. A link is only flagged as suspicious
 * when several independent signals agree, and the confidence level and the
 * specific signals are always shown so a human can overrule the judgement.
 */

import type {
  BacklinkAnalysis,
  BacklinkDataset,
  BacklinkRecord,
  MetricDelta,
  OutreachTarget,
  SuspiciousLink,
} from '../core/types.js';
import { toDomain } from '../core/urls.js';
import { groupBy, sortByDesc, take, tokenize } from '../core/util.js';
import { delta } from '../state/history.js';
import type { InsightIndex } from '../data/insights.js';

export interface BacklinkAnalysisOptions {
  readonly dataset: BacklinkDataset;
  readonly previous?: BacklinkDataset;
  readonly index: InsightIndex;
  readonly siteDomain: string;
}

/** Anchor phrases that indicate a paid or manipulated link when combined. */
const SPAM_ANCHOR_MARKERS = [
  'casino',
  'porn',
  'viagra',
  'cialis',
  'payday loan',
  'escort',
  'replica watch',
  'buy followers',
  'essay writing',
  'betting',
  'crypto pump',
];

/** TLDs disproportionately used by link networks. Weak signal on its own. */
const HIGH_RISK_TLDS = ['.xyz', '.top', '.loan', '.click', '.gq', '.cf', '.tk', '.ml'];

export function analyzeBacklinks(options: BacklinkAnalysisOptions): BacklinkAnalysis {
  const { dataset, previous } = options;

  const currentDomains = new Set(dataset.records.map((record) => record.sourceDomain));
  const previousDomains = new Set(previous?.records.map((record) => record.sourceDomain) ?? []);

  const newDomains = [...currentDomains].filter((domain) => !previousDomains.has(domain));
  const lostDomains = [...previousDomains].filter((domain) => !currentDomains.has(domain));

  const referringDomains: MetricDelta = delta(
    dataset.referringDomains,
    previous?.referringDomains ?? null,
  );
  const totalBacklinks: MetricDelta = delta(
    dataset.totalBacklinks,
    previous?.totalBacklinks ?? null,
  );

  return {
    provider: dataset.provider,
    referringDomains,
    totalBacklinks,
    newDomains: take(newDomains, 25),
    lostDomains: take(lostDomains, 25),
    brokenBacklinks: findBrokenBacklinks(dataset),
    suspicious: findSuspiciousDomains(dataset),
    outreachTargets: findOutreachTargets(options),
  };
}

/**
 * Links pointing at URLs that no longer resolve.
 *
 * These are the highest-value backlink fix available: the authority already
 * exists and is simply being thrown away by a 404. A redirect recovers it in
 * minutes.
 */
function findBrokenBacklinks(dataset: BacklinkDataset): BacklinkRecord[] {
  const broken = dataset.records.filter((record) => record.isBroken === true);
  return take(
    sortByDesc(broken, (record) => record.domainRating ?? 0),
    20,
  );
}

/**
 * Flag domains only when multiple independent signals agree.
 *
 * The scoring is deliberately conservative: a domain needs at least two
 * distinct signals to appear at all, and `high` confidence requires four.
 * Even then the recommendation is to review, never to disavow automatically -
 * disavowing a legitimate link is a self-inflicted ranking loss that is hard
 * to detect and slow to reverse.
 */
export function findSuspiciousDomains(dataset: BacklinkDataset): SuspiciousLink[] {
  const byDomain = groupBy(dataset.records, (record) => record.sourceDomain);
  const suspicious: SuspiciousLink[] = [];

  for (const [domain, records] of byDomain) {
    const signals: string[] = [];

    // Signal 1: spam vocabulary in anchors.
    const spammyAnchors = records.filter((record) =>
      SPAM_ANCHOR_MARKERS.some((marker) => (record.anchor ?? '').toLowerCase().includes(marker)),
    );
    if (spammyAnchors.length > 0) {
      signals.push(
        `${spammyAnchors.length} anchor ${spammyAnchors.length === 1 ? 'text uses' : 'texts use'} vocabulary associated with link spam`,
      );
    }

    // Signal 2: sitewide footprint - many links, all with identical anchors.
    if (records.length >= 20) {
      const uniqueAnchors = new Set(records.map((record) => (record.anchor ?? '').toLowerCase()));
      if (uniqueAnchors.size <= 2) {
        signals.push(
          `${records.length} links from this domain use only ${uniqueAnchors.size} distinct ${uniqueAnchors.size === 1 ? 'anchor' : 'anchors'}, which is a sitewide template footprint`,
        );
      }
    }

    // Signal 3: high-risk TLD.
    if (HIGH_RISK_TLDS.some((tld) => domain.endsWith(tld))) {
      signals.push(
        `the domain uses ${HIGH_RISK_TLDS.find((tld) => domain.endsWith(tld))}, a TLD common in link networks`,
      );
    }

    // Signal 4: exact-match commercial anchors from a very low authority domain.
    // Only meaningful *alongside* other signals - never on its own.
    const rating = records[0]?.domainRating;
    const hasExactMatchAnchors = records.some((record) => {
      const anchor = (record.anchor ?? '').toLowerCase();
      return tokenize(anchor).length >= 2 && /\b(buy|cheap|best|discount|order)\b/.test(anchor);
    });
    if (rating !== undefined && rating < 10 && hasExactMatchAnchors && signals.length > 0) {
      signals.push(`domain rating is ${rating} and anchors are commercially exact-match`);
    }

    // Signal 5: a domain that only ever links, never gets crawled as content.
    const allNofollow =
      records.length >= 5 && records.every((record) => record.isNofollow === true);
    if (allNofollow && signals.length > 0) {
      signals.push('every link from this domain is nofollow, so it passes no authority regardless');
    }

    if (signals.length < 2) continue;

    const confidence: SuspiciousLink['confidence'] =
      signals.length >= 4 ? 'high' : signals.length === 3 ? 'medium' : 'low';

    suspicious.push({
      domain,
      signals,
      confidence,
      recommendation:
        confidence === 'high'
          ? 'Review manually. If the domain is plainly a link network with no legitimate audience, consider disavowing. Confirm by visiting the linking page first.'
          : 'Monitor. There is not enough evidence to act, and disavowing a legitimate link costs more than leaving a questionable one in place.',
    });
  }

  return take(
    sortByDesc(suspicious, (link) => link.signals.length),
    15,
  );
}

/**
 * Domains worth pitching.
 *
 * Derived from the profile itself: domains that already link to the site once
 * from a strong page are far more likely to link again than a cold prospect,
 * and they are the only outreach targets this system can justify from
 * observed data. No third-party prospect list is invented.
 */
function findOutreachTargets(options: BacklinkAnalysisOptions): OutreachTarget[] {
  const { dataset, index } = options;
  const byDomain = groupBy(dataset.records, (record) => record.sourceDomain);

  const targets: OutreachTarget[] = [];
  for (const [domain, records] of byDomain) {
    const rating = records[0]?.domainRating ?? 0;
    // A single link from a strong domain is an established relationship.
    if (rating < 30 || records.length > 3) continue;

    const linkedPaths = new Set(
      records.map((record) => toDomain(record.targetUrl) && record.targetUrl),
    );
    const topCommercial = sortByDesc(
      index.pages.filter((page) => page.role === 'commercial'),
      (page) => (page.revenue ?? 0) * 10 + page.clicks,
    )[0];

    targets.push({
      domain,
      reason: `${domain} (DR ${rating}) already links to this site ${records.length === 1 ? 'once' : `${records.length} times`}, so a relationship exists and a second placement is far more achievable than a cold pitch.`,
      suggestedAngle: topCommercial
        ? `Offer an updated resource or original data that would strengthen their existing article, and propose ${topCommercial.path} as the natural reference.`
        : 'Offer an updated resource or original data that would strengthen their existing article.',
      evidenceUrls: take(
        [...linkedPaths].filter((url): url is string => typeof url === 'string'),
        3,
      ),
    });
  }

  return take(
    sortByDesc(targets, (target) => target.evidenceUrls.length),
    10,
  );
}

/** The message shown wherever backlink analysis would appear but cannot run. */
export const BACKLINKS_UNAVAILABLE_MESSAGE = [
  'Backlink analysis unavailable.',
  'Connect an approved backlink data provider (Ahrefs, DataForSEO or Semrush) in Composio to enable it.',
  'Every other analysis in this report is unaffected.',
].join(' ');
