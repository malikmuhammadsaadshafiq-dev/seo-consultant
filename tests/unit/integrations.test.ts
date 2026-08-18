import { describe, expect, it, vi } from 'vitest';
import {
  aggregateMetrics,
  normalizeSearchAnalytics,
  toPageRecords,
  toQueryPageRecords,
  buildSearchDataset,
  SearchConsoleProvider,
} from '../../src/integrations/search-console.js';
import {
  buildAnalyticsDataset,
  flattenPropertySummaries,
  normalizeRunReport,
  readMetric,
} from '../../src/integrations/analytics.js';
import { normalizeBacklinks } from '../../src/integrations/backlinks.js';
import { normalizePageSpeed } from '../../src/integrations/performance.js';
import {
  isAllowedByRobots,
  parseHtml,
  parseRobots,
  normalizeFirecrawlPage,
} from '../../src/integrations/crawler.js';
import { ComposioClient, extractArray } from '../../src/integrations/composio.js';
import {
  discoverBestMatch,
  OPERATIONS,
  ToolResolver,
  emptyResolutionCache,
} from '../../src/integrations/tool-registry.js';
import { silentLogger } from '../../src/core/logger.js';
import { SeoError } from '../../src/core/errors.js';

const logger = silentLogger();
const httpConfig = { timeoutMs: 1000, retries: 0 };
const composioConfig = { apiKey: 'test-key', userId: 'default', baseUrl: 'https://api.test' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Search Console normalization', () => {
  const raw = {
    rows: [
      {
        keys: ['best running shoes'],
        clicks: 1102,
        impressions: 38421,
        ctr: 0.0287,
        position: 12.4,
      },
      { keys: ['trail shoes'], clicks: 340, impressions: 8900, ctr: 0.038, position: 9.4 },
    ],
  };

  it('reads the plain Google envelope', () => {
    const rows = normalizeSearchAnalytics(raw);
    expect(rows.length).toBe(2);
    expect(rows[0]?.clicks).toBe(1102);
    expect(rows[0]?.position).toBe(12.4);
  });

  it('reads a Composio-wrapped envelope and a bare array identically', () => {
    // The wrapping differs between the REST API, the MCP tool and provider
    // versions; accepting all shapes removes a whole class of breakage.
    expect(normalizeSearchAnalytics({ data: raw }).length).toBe(2);
    expect(normalizeSearchAnalytics({ data: { rows: raw.rows } }).length).toBe(2);
    expect(normalizeSearchAnalytics(raw.rows).length).toBe(2);
    expect(normalizeSearchAnalytics({ items: raw.rows }).length).toBe(2);
  });

  it('returns nothing rather than throwing on unusable input', () => {
    expect(normalizeSearchAnalytics(null)).toEqual([]);
    expect(normalizeSearchAnalytics({})).toEqual([]);
    expect(normalizeSearchAnalytics('nonsense')).toEqual([]);
  });

  it('recomputes CTR when the provider omits it', () => {
    const rows = normalizeSearchAnalytics({
      rows: [{ keys: ['x'], clicks: 50, impressions: 1000, position: 5 }],
    });
    expect(rows[0]?.ctr).toBeCloseTo(0.05, 5);
  });

  it('coerces string metrics that some providers emit', () => {
    const rows = normalizeSearchAnalytics({
      rows: [{ keys: ['x'], clicks: '50', impressions: '1000', ctr: '0.05', position: '5.5' }],
    });
    expect(rows[0]?.clicks).toBe(50);
    expect(rows[0]?.position).toBe(5.5);
  });

  it('canonicalizes page URLs so GSC and GA4 join', () => {
    const pages = toPageRecords(
      normalizeSearchAnalytics({
        rows: [
          {
            keys: ['https://example.com/blog/post/'],
            clicks: 10,
            impressions: 100,
            ctr: 0.1,
            position: 5,
          },
        ],
      }),
      '2025-03-10T00:00:00Z',
    );
    expect(pages[0]?.page).toBe('/blog/post');
  });

  it('keeps the query and page together in the join slice', () => {
    const records = toQueryPageRecords(
      normalizeSearchAnalytics({
        rows: [
          {
            keys: ['shoes', 'https://example.com/a/'],
            clicks: 10,
            impressions: 100,
            ctr: 0.1,
            position: 5,
          },
          // A row missing the page dimension must be dropped, not half-read.
          { keys: ['shoes'], clicks: 5, impressions: 50, ctr: 0.1, position: 5 },
        ],
      }),
      '2025-03-10T00:00:00Z',
    );
    expect(records.length).toBe(1);
    expect(records[0]).toMatchObject({ query: 'shoes', page: '/a' });
  });

  it('weights aggregate position by impressions', () => {
    const metrics = aggregateMetrics([
      { clicks: 100, impressions: 10_000, ctr: 0.01, position: 2 },
      { clicks: 1, impressions: 100, ctr: 0.01, position: 60 },
    ]);
    expect(metrics.clicks).toBe(101);
    expect(metrics.impressions).toBe(10_100);
    expect(metrics.position).toBeLessThan(3);
    expect(metrics.ctr).toBeCloseTo(101 / 10_100, 5);
  });

  it('derives site totals from pages, not queries, because Google withholds queries', () => {
    const dataset = buildSearchDataset({
      range: { start: '2025-03-03', end: '2025-03-09' },
      // Queries only account for 60 clicks...
      queries: normalizeSearchAnalytics({
        rows: [{ keys: ['a'], clicks: 60, impressions: 1000, ctr: 0.06, position: 5 }],
      }),
      // ...but pages show the true 100, including anonymized long-tail traffic.
      pages: normalizeSearchAnalytics({
        rows: [{ keys: ['/a'], clicks: 100, impressions: 2000, ctr: 0.05, position: 6 }],
      }),
      queryPages: [],
      collectedAt: '2025-03-10T00:00:00Z',
    });
    expect(dataset.totals.clicks).toBe(100);
  });
});

describe('GA4 normalization', () => {
  const report = {
    dimensionHeaders: [{ name: 'landingPagePlusQueryString' }],
    metricHeaders: [
      { name: 'sessions' },
      { name: 'totalUsers' },
      { name: 'engagedSessions' },
      { name: 'keyEvents' },
      { name: 'totalRevenue' },
    ],
    rows: [
      {
        dimensionValues: [{ value: '/blog/post' }],
        metricValues: [
          { value: '1180' },
          { value: '1015' },
          { value: '802' },
          { value: '37' },
          { value: '4210.5' },
        ],
      },
    ],
    totals: [
      {
        metricValues: [
          { value: '1180' },
          { value: '1015' },
          { value: '802' },
          { value: '37' },
          { value: '4210.5' },
        ],
      },
    ],
    currencyCode: 'USD',
  };

  it('zips parallel header and value arrays into named metrics', () => {
    const result = normalizeRunReport(report);
    expect(result.rows[0]?.metrics.sessions).toBe(1180);
    expect(result.rows[0]?.metrics.totalRevenue).toBeCloseTo(4210.5, 2);
    expect(result.rows[0]?.dimensions[0]).toBe('/blog/post');
    expect(result.currency).toBe('USD');
  });

  it('unwraps a Composio-wrapped report', () => {
    expect(normalizeRunReport({ data: report }).rows.length).toBe(1);
  });

  it('reads a metric under either its modern or legacy name', () => {
    // GA4 renamed conversions to keyEvents in 2024; properties on either side
    // of that migration reject the other name outright.
    expect(readMetric({ keyEvents: 37 }, 'conversions')).toBe(37);
    expect(readMetric({ conversions: 21 }, 'conversions')).toBe(21);
    expect(readMetric({ totalRevenue: 100 }, 'revenue')).toBe(100);
    expect(readMetric({ purchaseRevenue: 90 }, 'revenue')).toBe(90);
    expect(readMetric({}, 'revenue')).toBe(0);
  });

  it('sums rows when the response omits totals', () => {
    const { totals, ...withoutTotals } = report;
    void totals;
    const result = normalizeRunReport(withoutTotals);
    expect(result.totals.sessions).toBe(1180);
  });

  it('normalizes landing page paths and computes per-page economics', () => {
    const dataset = buildAnalyticsDataset({
      range: { start: '2025-03-03', end: '2025-03-09' },
      landingPages: normalizeRunReport({
        ...report,
        rows: [
          {
            dimensionValues: [{ value: 'https://example.com/blog/post/?utm_source=x' }],
            metricValues: [
              { value: '100' },
              { value: '90' },
              { value: '60' },
              { value: '5' },
              { value: '500' },
            ],
          },
        ],
      }),
      channels: { rows: [], totals: {}, unavailableMetrics: [], currency: 'USD' },
      collectedAt: '2025-03-10T00:00:00Z',
    });

    expect(dataset.organicLandingPages[0]?.path).toBe('/blog/post');
    expect(dataset.totals.sessions).toBe(100);
    expect(dataset.totals.revenue).toBe(500);
  });

  it('drops zero-session rows that would pollute the join', () => {
    const dataset = buildAnalyticsDataset({
      range: { start: '2025-03-03', end: '2025-03-09' },
      landingPages: normalizeRunReport({
        ...report,
        rows: [
          {
            dimensionValues: [{ value: '/empty' }],
            metricValues: [
              { value: '0' },
              { value: '0' },
              { value: '0' },
              { value: '0' },
              { value: '0' },
            ],
          },
        ],
      }),
      channels: { rows: [], totals: {}, unavailableMetrics: [], currency: 'USD' },
      collectedAt: '2025-03-10T00:00:00Z',
    });
    expect(dataset.organicLandingPages.length).toBe(0);
  });
});

describe('backlink normalization', () => {
  it('accepts differing vendor field names', () => {
    const records = normalizeBacklinks(
      [
        {
          url_from: 'https://a.com/p',
          url_to: 'https://mine.com/',
          domain_rating: 45,
          anchor: 'shoes',
        },
        {
          source_url: 'https://b.com/p',
          target_url: 'https://mine.com/x',
          domainRating: '30',
          nofollow: 'true',
        },
      ],
      { provider: 'test', collectedAt: '2025-03-10T00:00:00Z' },
    );
    expect(records.length).toBe(2);
    expect(records[0]?.sourceDomain).toBe('a.com');
    expect(records[1]?.domainRating).toBe(30);
    expect(records[1]?.isNofollow).toBe(true);
  });

  it('drops rows it cannot resolve rather than guessing', () => {
    const records = normalizeBacklinks([{ anchor: 'orphaned row' }], {
      provider: 'test',
      collectedAt: '2025-03-10T00:00:00Z',
    });
    expect(records).toEqual([]);
  });
});

describe('PageSpeed normalization', () => {
  it('prefers field data over lab data', () => {
    const record = normalizePageSpeed(
      {
        lighthouseResult: {
          categories: { performance: { score: 0.42 } },
          audits: { 'largest-contentful-paint': { numericValue: 5200 } },
        },
        loadingExperience: {
          metrics: {
            LARGEST_CONTENTFUL_PAINT_MS: { percentile: 3100 },
            INTERACTION_TO_NEXT_PAINT: { percentile: 210 },
            CUMULATIVE_LAYOUT_SHIFT_SCORE: { percentile: 12 },
          },
        },
      },
      { url: 'https://example.com/', strategy: 'mobile', collectedAt: '2025-03-10T00:00:00Z' },
    );

    expect(record?.performanceScore).toBe(42);
    // Field LCP (3100) wins over the lab value (5200).
    expect(record?.lcpMs).toBe(3100);
    expect(record?.fieldData).toBe(true);
    // CrUX reports CLS scaled by 100.
    expect(record?.cls).toBeCloseTo(0.12, 3);
  });

  it('falls back to lab data and flags the assumption', () => {
    const record = normalizePageSpeed(
      {
        lighthouseResult: {
          categories: { performance: { score: 0.9 } },
          audits: { 'largest-contentful-paint': { numericValue: 1800 } },
        },
      },
      { url: 'https://example.com/', strategy: 'mobile', collectedAt: '2025-03-10T00:00:00Z' },
    );
    expect(record?.fieldData).toBe(false);
    expect(record?.lcpMs).toBe(1800);
    expect(record?.provenance.assumptions?.length).toBeGreaterThan(0);
  });
});

describe('HTML parsing', () => {
  const html = `
    <html><head>
      <title>  Best Running Shoes &amp; Gear </title>
      <meta name="description" content="Tested by real runners.">
      <link rel="canonical" href="https://example.com/blog/post">
      <meta name="robots" content="INDEX, FOLLOW">
    </head><body>
      <h1>Best Running Shoes</h1>
      <h2>How we tested</h2><h2>Our picks</h2>
      <p>Some body copy with several words in it.</p>
      <a href="/products/shoes">Shop shoes</a>
      <a href="https://example.com/blog/other">Other post</a>
      <a href="https://external.com/x" rel="nofollow">External</a>
      <a href="mailto:hi@example.com">Email</a>
      <script>var a = '<a href="/fake">not a link</a>';</script>
    </body></html>`;

  const parsed = parseHtml(html, 'https://example.com/blog/post');

  it('extracts and decodes head metadata', () => {
    expect(parsed.title).toBe('Best Running Shoes & Gear');
    expect(parsed.metaDescription).toBe('Tested by real runners.');
    expect(parsed.canonical).toBe('https://example.com/blog/post');
    expect(parsed.robotsMeta).toBe('index, follow');
  });

  it('extracts headings', () => {
    expect(parsed.h1).toEqual(['Best Running Shoes']);
    expect(parsed.h2).toEqual(['How we tested', 'Our picks']);
  });

  it('resolves relative links and ignores non-http schemes', () => {
    const hrefs = parsed.links.map((link) => link.href);
    expect(hrefs).toContain('https://example.com/products/shoes');
    expect(hrefs).toContain('https://example.com/blog/other');
    expect(hrefs).toContain('https://external.com/x');
    expect(hrefs.some((href) => href.startsWith('mailto:'))).toBe(false);
  });

  it('does not treat markup inside script tags as content', () => {
    expect(parsed.links.some((link) => link.href.includes('/fake'))).toBe(false);
  });

  it('counts words from the body only', () => {
    expect(parsed.wordCount).toBeGreaterThan(3);
    expect(parsed.wordCount).toBeLessThan(60);
  });

  it('survives malformed markup', () => {
    expect(() => parseHtml('<html><h1>unclosed', 'https://example.com/')).not.toThrow();
    expect(parseHtml('', 'https://example.com/').links).toEqual([]);
  });

  it('normalizes a Firecrawl response into the same shape', () => {
    const page = normalizeFirecrawlPage(
      {
        data: {
          html,
          metadata: {
            sourceURL: 'https://example.com/blog/post',
            statusCode: 200,
            title: 'From metadata',
          },
        },
      },
      '2025-03-10T00:00:00Z',
    );
    expect(page?.url).toBe('https://example.com/blog/post');
    expect(page?.title).toBe('From metadata');
    expect(page?.internalLinks.length).toBeGreaterThan(0);
    expect(page?.provenance.source).toBe('crawler');
  });
});

describe('robots.txt', () => {
  const robots = `
    User-agent: *
    Disallow: /admin
    Disallow: /*.pdf$
    Allow: /admin/public
    Crawl-delay: 2

    User-agent: seoconsultantbot
    Disallow: /private

    Sitemap: https://example.com/sitemap.xml
  `;

  it('selects the group naming our bot over the wildcard group', () => {
    const rules = parseRobots(robots, 'seoconsultantbot');
    expect(rules.disallow).toEqual(['/private']);
  });

  it('falls back to the wildcard group for other agents', () => {
    const rules = parseRobots(robots, 'someotherbot');
    expect(rules.disallow).toContain('/admin');
    expect(rules.crawlDelayMs).toBe(2000);
    expect(rules.sitemaps).toContain('https://example.com/sitemap.xml');
  });

  it('honours Disallow, wildcards and end-anchors', () => {
    const rules = parseRobots(robots, 'someotherbot');
    expect(isAllowedByRobots('/admin/secret', rules)).toBe(false);
    expect(isAllowedByRobots('/reports/annual.pdf', rules)).toBe(false);
    expect(isAllowedByRobots('/blog/post', rules)).toBe(true);
  });

  it('lets the longest match win, with ties going to Allow', () => {
    const rules = parseRobots(robots, 'someotherbot');
    expect(isAllowedByRobots('/admin/public/page', rules)).toBe(true);
  });

  it('treats a missing robots.txt as no restrictions', () => {
    const rules = parseRobots('');
    expect(isAllowedByRobots('/anything', rules)).toBe(true);
  });
});

describe('Composio client', () => {
  it('unwraps a successful tool execution', async () => {
    // Parameters are declared explicitly so the mock's call tuple stays typed
    // and the request body can be asserted on below.
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse({ successful: true, data: { rows: [] } }),
    );
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });

    const result = await client.execute('SOME_TOOL', { a: 1 });
    expect(result.successful).toBe(true);

    const [, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init?.body));
    expect(body.user_id).toBe('default');
    expect(body.arguments).toEqual({ a: 1 });
  });

  it('turns an expired Google token into an actionable error', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        successful: false,
        error: 'invalid_grant: Token has been expired or revoked.',
      }),
    );
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });

    const error = await client
      .execute('SOME_TOOL', {})
      .catch((caught: unknown) => caught as SeoError);
    expect(error).toBeInstanceOf(SeoError);
    expect((error as SeoError).code).toBe('AUTH_EXPIRED');
    expect((error as SeoError).remediation).toMatch(/seo-connect/);
  });

  it('maps a 401 to an auth failure naming the fix', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'Unauthorized' }, 401));
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });

    const error = await client.execute('X', {}).catch((caught: unknown) => caught as SeoError);
    expect((error as SeoError).code).toBe('AUTH_FAILED');
    expect((error as SeoError).remediation).toMatch(/api key/i);
  });

  it('marks rate limiting retryable', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ message: 'slow down' }, 429));
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });

    const error = await client.execute('X', {}).catch((caught: unknown) => caught as SeoError);
    expect((error as SeoError).code).toBe('RATE_LIMITED');
    expect((error as SeoError).retryable).toBe(true);
  });

  it('retries transient server errors then succeeds', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return calls === 1
        ? jsonResponse({ message: 'boom' }, 503)
        : jsonResponse({ successful: true, data: { ok: true } });
    });
    const client = new ComposioClient({
      config: composioConfig,
      http: { timeoutMs: 1000, retries: 2 },
      logger,
      fetch: fetchMock,
    });

    const result = await client.execute('X', {});
    expect(result.successful).toBe(true);
    expect(calls).toBe(2);
  });

  it('refuses to run without an API key, and says where to get one', async () => {
    const client = new ComposioClient({
      config: { ...composioConfig, apiKey: undefined },
      http: httpConfig,
      logger,
    });
    const error = await client.execute('X', {}).catch((caught: unknown) => caught as SeoError);
    expect((error as SeoError).code).toBe('NOT_CONNECTED');
    expect((error as SeoError).remediation).toMatch(/composio\.dev/);
  });

  it('accepts every envelope shape the API has used for lists', () => {
    expect(extractArray([1, 2])).toEqual([1, 2]);
    expect(extractArray({ items: [1] })).toEqual([1]);
    expect(extractArray({ data: [2] })).toEqual([2]);
    expect(extractArray({ data: { items: [3] } })).toEqual([3]);
    expect(extractArray({ nothing: true })).toEqual([]);
  });
});

describe('tool slug resolution', () => {
  const catalog = [
    { slug: 'GOOGLEANALYTICS_RUN_REPORT', description: 'Run a GA4 Data API report' },
    { slug: 'GOOGLEANALYTICS_RUN_REALTIME_REPORT', description: 'Realtime report' },
    { slug: 'GOOGLESEARCHCONSOLE_QUERY_SEARCH_ANALYTICS', description: 'Search analytics query' },
  ];

  it('discovers a tool by keywords when the slug is unknown', () => {
    const spec = OPERATIONS['ga4.runReport'];
    expect(discoverBestMatch(spec, catalog)).toBe('GOOGLEANALYTICS_RUN_REPORT');
  });

  it('refuses excluded tools, so it never binds to the realtime endpoint', () => {
    const spec = OPERATIONS['ga4.runReport'];
    const onlyRealtime = catalog.filter((tool) => tool.slug.includes('REALTIME'));
    expect(discoverBestMatch(spec, onlyRealtime)).toBeNull();
  });

  it('returns null rather than a wrong guess when nothing matches', () => {
    expect(discoverBestMatch(OPERATIONS['backlinks.list'], catalog)).toBeNull();
  });

  it('uses a candidate slug without a network call when the catalog is empty', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ items: [] }));
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });

    const slug = await resolver.resolve('gsc.searchAnalytics');
    expect(slug).toBe(OPERATIONS['gsc.searchAnalytics'].candidates[0]);
  });

  it('caches a resolution so discovery is paid once', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ items: catalog }));
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });

    await resolver.resolve('ga4.runReport');
    const callsAfterFirst = fetchMock.mock.calls.length;
    await resolver.resolve('ga4.runReport');
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);

    expect(resolver.snapshot().resolved['ga4.runReport']).toBe('GOOGLEANALYTICS_RUN_REPORT');
  });

  it('explains what to connect when a toolkit is absent', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ items: [] }));
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });

    // Backlink operations have candidates too, so force a catalog with an
    // unrelated tool to exercise the failure path.
    const failing = new ToolResolver({
      client: {
        listTools: async () => [{ slug: 'UNRELATED_TOOL' }],
      } as unknown as ComposioClient,
      logger,
      cache: emptyResolutionCache(),
    });
    const error = await failing
      .resolve('backlinks.list')
      .catch((caught: unknown) => caught as SeoError);
    expect((error as SeoError).code).toBe('CAPABILITY_UNAVAILABLE');
    // The catalog responded, so the fix is to re-discover rather than to
    // connect a toolkit the user already has.
    expect((error as SeoError).remediation).toMatch(/refresh-tools/);
    expect((error as SeoError).message).toMatch(/backlinks/i);
    void resolver;
  });
});

describe('Search Console provider', () => {
  it('paginates until the provider returns a short page', async () => {
    let call = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/tools?')) return jsonResponse({ items: [] });
      call += 1;
      const rows = Array.from({ length: call === 1 ? 25_000 : 10 }, (_, i) => ({
        keys: [`q${call}-${i}`],
        clicks: 1,
        impressions: 10,
        ctr: 0.1,
        position: 5,
      }));
      return jsonResponse({ successful: true, data: { rows } });
    });

    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });
    const provider = new SearchConsoleProvider({ client, resolver });

    const rows = await provider.searchAnalytics({
      siteUrl: 'sc-domain:example.com',
      range: { start: '2025-03-03', end: '2025-03-09' },
      dimensions: ['query'],
    });

    expect(rows.length).toBe(25_010);
    expect(call).toBe(2);
  });

  it('explains an empty property list rather than returning nothing', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/tools?')
        ? jsonResponse({ items: [] })
        : jsonResponse({ successful: true, data: { siteEntry: [] } }),
    );
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });
    const provider = new SearchConsoleProvider({ client, resolver });

    const error = await provider.listSites().catch((caught: unknown) => caught as SeoError);
    expect((error as SeoError).code).toBe('PROPERTY_NOT_SELECTED');
    expect((error as SeoError).remediation).toMatch(/search\.google\.com/);
  });

  it('reads site entries from the Google envelope', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/tools?')
        ? jsonResponse({ items: [] })
        : jsonResponse({
            successful: true,
            data: {
              siteEntry: [{ siteUrl: 'sc-domain:example.com', permissionLevel: 'siteOwner' }],
            },
          }),
    );
    const client = new ComposioClient({
      config: composioConfig,
      http: httpConfig,
      logger,
      fetch: fetchMock,
    });
    const resolver = new ToolResolver({ client, logger, cache: emptyResolutionCache() });
    const provider = new SearchConsoleProvider({ client, resolver });

    const sites = await provider.listSites();
    expect(sites).toEqual([{ siteUrl: 'sc-domain:example.com', permissionLevel: 'siteOwner' }]);
  });
});

// Payload shapes below were captured from a live Composio account rather than
// invented, so a provider rename shows up here as a failing test.
describe('GA4 property discovery', () => {
  it('flattens properties out of the account-summaries envelope', () => {
    const raw = {
      accountSummaries: [
        {
          account: 'accounts/217095229',
          displayName: 'Google Ads Account',
          name: 'accountSummaries/217095229',
          propertySummaries: [
            {
              property: 'properties/462757077',
              displayName: 'wood-56621',
              propertyType: 'PROPERTY_TYPE_ORDINARY',
            },
          ],
        },
        {
          account: 'accounts/298912368',
          name: 'accountSummaries/298912368',
          propertySummaries: [
            { property: 'properties/423252235', displayName: 'CodHolic' },
            { property: 'properties/462267424', displayName: 'cattle-monitoring' },
          ],
        },
      ],
    };

    expect(flattenPropertySummaries(raw)).toEqual([
      {
        property: 'properties/462757077',
        displayName: 'wood-56621',
        propertyType: 'PROPERTY_TYPE_ORDINARY',
      },
      { property: 'properties/423252235', displayName: 'CodHolic' },
      { property: 'properties/462267424', displayName: 'cattle-monitoring' },
    ]);
  });

  it('never mistakes an account summary for a property', () => {
    const flattened = flattenPropertySummaries({
      accountSummaries: [
        { name: 'accountSummaries/217095229', propertySummaries: [{ property: 'properties/1' }] },
      ],
    });
    expect(JSON.stringify(flattened)).not.toContain('accountSummaries/');
  });

  it('passes an already-flat property list through unchanged', () => {
    const flat = [{ name: 'properties/9', displayName: 'Direct' }];
    expect(flattenPropertySummaries(flat)).toEqual(flat);
    expect(flattenPropertySummaries({ items: flat })).toEqual(flat);
  });
});

describe('toolkit and operation slugs', () => {
  it('uses the underscored toolkit slugs Composio actually publishes', () => {
    expect(OPERATIONS['gsc.searchAnalytics'].toolkit).toBe('google_search_console');
    expect(OPERATIONS['ga4.runReport'].toolkit).toBe('google_analytics');
  });

  it('resolves GA4 property discovery to the account-summaries tool', () => {
    const catalog = [
      { slug: 'GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES', description: 'List account summaries' },
      { slug: 'GOOGLE_ANALYTICS_GET_PROPERTY', description: 'Get a single property' },
      { slug: 'GOOGLE_ANALYTICS_RUN_REPORT', description: 'Run a report' },
    ];
    expect(discoverBestMatch(OPERATIONS['ga4.listProperties'], catalog)).toBe(
      'GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES',
    );
    expect(discoverBestMatch(OPERATIONS['ga4.listAccounts'], catalog)).toBe(
      'GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES',
    );
  });

  it('lists every live Search Console slug as a candidate', () => {
    const live = [
      'GOOGLE_SEARCH_CONSOLE_LIST_SITES',
      'GOOGLE_SEARCH_CONSOLE_SEARCH_ANALYTICS_QUERY',
      'GOOGLE_SEARCH_CONSOLE_INSPECT_URL',
      'GOOGLE_SEARCH_CONSOLE_LIST_SITEMAPS',
    ];
    const candidates = new Set(
      Object.values(OPERATIONS).flatMap((spec) => spec.candidates as readonly string[]),
    );
    for (const slug of live) expect(candidates.has(slug)).toBe(true);
  });
});
