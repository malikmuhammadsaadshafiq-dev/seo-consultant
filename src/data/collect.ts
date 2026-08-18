/**
 * Dataset assembly.
 *
 * Fans out to every available provider, normalizes the results, and returns
 * one `SeoDataset`. This is the only place that knows how many providers
 * exist; everything above it sees a single object.
 *
 * Two collection modes are supported deliberately:
 *
 *   API mode - this module drives Composio over HTTP with an API key. Required
 *              for the unattended Monday routine, which has no conversation to
 *              call MCP tools from.
 *   MCP mode - Claude calls Composio's MCP tools during a conversation and
 *              writes the raw responses to disk; `ingestRawFiles` folds them
 *              into exactly the same dataset. No API key needed.
 *
 * Both paths share the provider normalizers, so the two modes cannot drift.
 *
 * Optional providers fail soft: a crawl that times out costs the technical
 * audit and nothing else. A required provider failing aborts the run with an
 * actionable error, because there is no meaningful SEO analysis without it.
 */

import { readFile } from 'node:fs/promises';
import type {
  AnalyticsDataset,
  BacklinkDataset,
  CapabilityReport,
  ComparisonWindow,
  CrawlDataset,
  DateRange,
  PerformanceDataset,
  SearchDataset,
  SeoDataset,
  Site,
} from '../core/types.js';
import { SeoError, toError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';
import { toPath } from '../core/urls.js';
import { sortByDesc, take } from '../core/util.js';
import { has } from '../integrations/capabilities.js';
import {
  buildAnalyticsDataset,
  GA4_DIMENSIONS,
  normalizeRunReport,
  type AnalyticsProvider,
} from '../integrations/analytics.js';
import { SiteCrawler } from '../integrations/crawler.js';
import type { PerformanceProvider } from '../integrations/performance.js';
import {
  buildSearchDataset,
  normalizeSearchAnalytics,
  type SearchConsoleProvider,
} from '../integrations/search-console.js';
import type { BacklinkProvider } from '../integrations/backlinks.js';

export interface CollectOptions {
  readonly site: Site;
  readonly window: ComparisonWindow;
  readonly capabilities: CapabilityReport;
  readonly logger: Logger;
  readonly searchConsole?: SearchConsoleProvider;
  readonly analytics?: AnalyticsProvider;
  readonly backlinks?: BacklinkProvider;
  readonly performance?: PerformanceProvider;
  /** Crawl budget. Higher is more thorough and slower. */
  readonly maxCrawlPages?: number;
  /** Skip the crawl entirely (used by `--fast` weekly runs). */
  readonly skipCrawl?: boolean;
  /** Number of top pages to test with PageSpeed Insights. 0 disables. */
  readonly performanceSampleSize?: number;
}

/**
 * Collect everything available for one site and one window.
 *
 * Search Console is fetched first and awaited, because the crawl seeds itself
 * from the top-performing pages - crawling the pages that actually earn
 * traffic matters far more than crawling the first N links found.
 */
export async function collectDataset(options: CollectOptions): Promise<SeoDataset> {
  const { site, window, capabilities, logger } = options;
  const collectedAt = new Date().toISOString();

  if (!has(capabilities, 'search-console') || !options.searchConsole || !site.gsc) {
    throw new SeoError({
      code: 'NOT_CONNECTED',
      message: 'Search Console data is required and is not available.',
      cause: 'No Search Console property is connected for this site.',
      remediation: 'Run /seo-connect and authorize Google Search Console.',
    });
  }

  // --- Search Console (required) ------------------------------------------
  logger.info('Collecting Search Console data…');
  const search = await collectSearch(
    options.searchConsole,
    site.gsc.siteUrl,
    window.current,
    collectedAt,
  );
  const searchPrevious = await collectSearch(
    options.searchConsole,
    site.gsc.siteUrl,
    window.previous,
    collectedAt,
  );
  logger.success(
    `Search Console: ${search.queries.length} queries, ${search.pages.length} pages, ${search.totals.clicks} clicks`,
  );

  // --- Optional providers, in parallel ------------------------------------
  const topPaths = take(
    sortByDesc(search.pages, (page) => page.clicks).map((page) => page.page),
    Math.min(options.maxCrawlPages ?? 200, 120),
  );

  const [analytics, analyticsPrevious, crawl, backlinks, performance] = await Promise.all([
    collectAnalyticsSafe(options, window.current, collectedAt),
    collectAnalyticsSafe(options, window.previous, collectedAt),
    collectCrawlSafe(options, topPaths),
    collectBacklinksSafe(options),
    collectPerformanceSafe(options, topPaths),
  ]);

  return {
    siteId: site.id,
    siteUrl: site.url,
    window,
    search,
    searchPrevious,
    analytics,
    analyticsPrevious,
    crawl,
    backlinks,
    performance,
    capabilities,
    collectedAt,
  };
}

// ---------------------------------------------------------------------------
// Search Console
// ---------------------------------------------------------------------------

async function collectSearch(
  provider: SearchConsoleProvider,
  siteUrl: string,
  range: DateRange,
  collectedAt: string,
): Promise<SearchDataset> {
  // Four slices, in parallel. The query+page join is the expensive one and the
  // most valuable, so it is always requested even on fast runs.
  const [queries, pages, queryPages, devices] = await Promise.all([
    provider.searchAnalytics({ siteUrl, range, dimensions: ['query'], rowLimit: 5_000 }),
    provider.searchAnalytics({ siteUrl, range, dimensions: ['page'], rowLimit: 5_000 }),
    provider.searchAnalytics({ siteUrl, range, dimensions: ['query', 'page'], rowLimit: 10_000 }),
    provider.searchAnalytics({ siteUrl, range, dimensions: ['device'], rowLimit: 10 }),
  ]);

  return buildSearchDataset({ range, queries, pages, queryPages, devices, collectedAt });
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

async function collectAnalyticsSafe(
  options: CollectOptions,
  range: DateRange,
  collectedAt: string,
): Promise<AnalyticsDataset | undefined> {
  const { site, analytics, capabilities, logger } = options;
  if (!analytics || !site.ga4?.propertyId || !has(capabilities, 'analytics')) return undefined;

  try {
    const [landingPages, channels] = await Promise.all([
      analytics.runReport({
        propertyId: site.ga4.propertyId,
        range,
        dimensions: [GA4_DIMENSIONS.landingPage],
        metrics: [
          'sessions',
          'users',
          'engagedSessions',
          'engagementRate',
          'conversions',
          'revenue',
        ],
        organicOnly: true,
        limit: 1_000,
        orderByMetric: 'sessions',
      }),
      analytics.runReport({
        propertyId: site.ga4.propertyId,
        range,
        dimensions: [GA4_DIMENSIONS.channel],
        metrics: ['sessions', 'conversions', 'revenue'],
        limit: 25,
      }),
    ]);

    if (landingPages.unavailableMetrics.length > 0) {
      logger.warn(
        `GA4 property does not expose: ${landingPages.unavailableMetrics.join(', ')}. Those figures are omitted rather than reported as zero.`,
      );
    }

    return buildAnalyticsDataset({ range, landingPages, channels, collectedAt });
  } catch (error) {
    // GA4 is optional: losing it costs conversion context, not the whole run.
    logger.warn(
      `GA4 collection failed, continuing without traffic data — ${toError(error).message}`,
    );
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Crawl
// ---------------------------------------------------------------------------

async function collectCrawlSafe(
  options: CollectOptions,
  seedPaths: readonly string[],
): Promise<CrawlDataset | undefined> {
  const { site, capabilities, logger } = options;
  if (options.skipCrawl || !has(capabilities, 'crawler') || !site.url) return undefined;

  try {
    logger.info(`Crawling ${site.url}…`);
    const crawler = new SiteCrawler({
      origin: site.url,
      seedPaths,
      maxPages: options.maxCrawlPages ?? 200,
      logger,
    });
    const crawl = await crawler.crawl();
    logger.success(
      `Crawled ${crawl.pages.length} pages${crawl.failures.length > 0 ? ` (${crawl.failures.length} failed)` : ''}${crawl.truncated ? ', truncated at the page limit' : ''}`,
    );
    return crawl;
  } catch (error) {
    logger.warn(
      `Crawl failed, so technical and internal-link analysis are unavailable — ${toError(error).message}`,
    );
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Backlinks
// ---------------------------------------------------------------------------

async function collectBacklinksSafe(options: CollectOptions): Promise<BacklinkDataset | undefined> {
  const { backlinks, site, capabilities, logger } = options;
  if (!backlinks || !has(capabilities, 'backlinks')) return undefined;

  try {
    logger.info('Collecting backlink data…');
    return await backlinks.fetch(site.url);
  } catch (error) {
    logger.warn(`Backlink collection failed — ${toError(error).message}`);
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Performance
// ---------------------------------------------------------------------------

async function collectPerformanceSafe(
  options: CollectOptions,
  topPaths: readonly string[],
): Promise<PerformanceDataset | undefined> {
  const { performance, site, capabilities, logger } = options;
  const sampleSize = options.performanceSampleSize ?? 5;
  if (!performance || sampleSize <= 0 || !has(capabilities, 'performance') || !site.url) {
    return undefined;
  }

  try {
    // PSI takes 10-30s per URL, so only the highest-traffic pages are tested.
    // Those are the pages where Core Web Vitals actually affect the business.
    const urls = take(topPaths, sampleSize).map((path) => `${site.url}${path}`);
    if (urls.length === 0) return undefined;
    logger.info(`Measuring Core Web Vitals on ${urls.length} top pages…`);
    return await performance.measure(urls);
  } catch (error) {
    logger.warn(`Performance measurement failed — ${toError(error).message}`);
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// MCP-mode ingestion
// ---------------------------------------------------------------------------

export type RawSourceKind =
  | 'gsc-queries'
  | 'gsc-pages'
  | 'gsc-query-pages'
  | 'gsc-devices'
  | 'ga4-landing-pages'
  | 'ga4-channels';

export interface RawIngestFile {
  readonly kind: RawSourceKind;
  readonly path: string;
  /** Which half of the comparison this file covers. */
  readonly period: 'current' | 'previous';
}

/**
 * Build a dataset from raw provider JSON captured by Claude via MCP tools.
 *
 * This is what lets the plugin work with zero API keys: Claude executes the
 * Composio MCP tool in-conversation, writes the response to disk, and the CLI
 * normalizes it through the exact same code path that API mode uses.
 */
export async function ingestRawFiles(input: {
  site: Site;
  window: ComparisonWindow;
  capabilities: CapabilityReport;
  files: readonly RawIngestFile[];
  logger: Logger;
}): Promise<SeoDataset> {
  const collectedAt = new Date().toISOString();
  const byKey = new Map<string, unknown>();

  for (const file of input.files) {
    try {
      byKey.set(`${file.period}:${file.kind}`, JSON.parse(await readFile(file.path, 'utf8')));
    } catch (error) {
      throw new SeoError({
        code: 'CONFIG_INVALID',
        message: `Could not read ingest file ${file.path}.`,
        cause: toError(error).message,
        remediation:
          'Confirm the file exists and contains the raw JSON returned by the Composio MCP tool.',
      });
    }
  }

  const rows = (period: 'current' | 'previous', kind: RawSourceKind) =>
    normalizeSearchAnalytics(byKey.get(`${period}:${kind}`) ?? []);

  const buildFor = (period: 'current' | 'previous', range: DateRange): SearchDataset =>
    buildSearchDataset({
      range,
      queries: rows(period, 'gsc-queries'),
      pages: rows(period, 'gsc-pages'),
      queryPages: rows(period, 'gsc-query-pages'),
      devices: rows(period, 'gsc-devices'),
      collectedAt,
    });

  const search = buildFor('current', input.window.current);
  if (search.queries.length === 0 && search.pages.length === 0) {
    throw new SeoError({
      code: 'INSUFFICIENT_DATA',
      message: 'The ingested Search Console files contain no rows.',
      cause:
        'The MCP tool returned an empty result, most likely because the date range predates the property or the property has no traffic yet.',
      remediation:
        'Verify the property in Search Console shows data for this period, then re-run the collection step.',
    });
  }

  const landingRaw = byKey.get('current:ga4-landing-pages');
  const channelRaw = byKey.get('current:ga4-channels');
  const analytics = landingRaw
    ? buildAnalyticsDataset({
        range: input.window.current,
        landingPages: normalizeRunReport(landingRaw),
        channels: channelRaw
          ? normalizeRunReport(channelRaw)
          : { rows: [], totals: {}, unavailableMetrics: [], currency: 'USD' },
        collectedAt,
      })
    : undefined;

  const previousLandingRaw = byKey.get('previous:ga4-landing-pages');
  const analyticsPrevious = previousLandingRaw
    ? buildAnalyticsDataset({
        range: input.window.previous,
        landingPages: normalizeRunReport(previousLandingRaw),
        channels: { rows: [], totals: {}, unavailableMetrics: [], currency: 'USD' },
        collectedAt,
      })
    : undefined;

  input.logger.success(
    `Ingested ${search.queries.length} queries and ${search.pages.length} pages from raw MCP output`,
  );

  return {
    siteId: input.site.id,
    siteUrl: input.site.url,
    window: input.window,
    search,
    searchPrevious: byKey.has('previous:gsc-pages')
      ? buildFor('previous', input.window.previous)
      : undefined,
    analytics,
    analyticsPrevious,
    capabilities: input.capabilities,
    collectedAt,
  };
}

/** Normalize a path list for crawl seeding. Exported for tests. */
export function normalizeSeedPaths(paths: readonly string[]): string[] {
  return [...new Set(paths.map(toPath))];
}
