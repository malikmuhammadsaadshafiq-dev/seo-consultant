/**
 * Google Analytics 4 provider (Data API).
 *
 * Answers: "What happens after users arrive on the site?"
 *
 * Two distinctions matter here and are easy to get wrong:
 *
 * 1. The **Data API** (`runReport`) is the reporting surface. The **Admin API**
 *    (`listAccounts` / `listProperties`) is only for discovery during
 *    onboarding. They are different APIs; this module keeps them separate.
 *
 * 2. GA4 renamed `conversions` to `keyEvents` in 2024, and properties on
 *    either side of that migration reject the other name outright. Rather than
 *    guess, `runReport` degrades metric-by-metric: it retries without the
 *    metrics the property rejected, so a property that lacks revenue still
 *    returns sessions and engagement instead of failing the whole report.
 */

import type {
  AnalyticsDataset,
  AnalyticsTotals,
  ChannelAnalytics,
  DateRange,
  LandingPageAnalytics,
  Provenance,
} from '../core/types.js';
import { SeoError } from '../core/errors.js';
import { isRecord, ratio, round } from '../core/util.js';
import { toPath } from '../core/urls.js';
import { extractArray, type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';

/** GA4 dimension holding the landing page path. */
const LANDING_PAGE_DIMENSION = 'landingPagePlusQueryString';
/** Channel grouping used to isolate organic search sessions. */
const CHANNEL_DIMENSION = 'sessionDefaultChannelGroup';
const ORGANIC_CHANNEL = 'Organic Search';

/** Metric names, newest first. The first that the property accepts is used. */
const METRIC_ALIASES: Record<string, readonly string[]> = {
  sessions: ['sessions'],
  users: ['totalUsers', 'activeUsers'],
  engagedSessions: ['engagedSessions'],
  engagementRate: ['engagementRate'],
  averageEngagementTime: ['userEngagementDuration', 'averageSessionDuration'],
  // GA4 (2024+) calls these key events; older properties still use conversions.
  conversions: ['keyEvents', 'conversions'],
  revenue: ['totalRevenue', 'purchaseRevenue'],
};

export interface ReportRow {
  readonly dimensions: readonly string[];
  readonly metrics: Readonly<Record<string, number>>;
}

export interface ReportResult {
  readonly rows: readonly ReportRow[];
  readonly totals: Readonly<Record<string, number>>;
  /** Metrics the property rejected, so callers can report honest gaps. */
  readonly unavailableMetrics: readonly string[];
  readonly currency: string;
}

function provenance(method: string, collectedAt: string): Provenance {
  return { source: 'ga4', confidence: 'observed', collectedAt, method };
}

// ---------------------------------------------------------------------------
// Normalization (shared by API mode and MCP mode)
// ---------------------------------------------------------------------------

/**
 * Convert a GA4 `runReport` response into rows keyed by metric name.
 *
 * GA4 returns parallel header/value arrays; zipping them here means no
 * downstream code has to care about column ordering.
 */
export function normalizeRunReport(raw: unknown): ReportResult {
  const body = unwrap(raw);
  const dimensionHeaders = headerNames(body.dimensionHeaders);
  const metricHeaders = headerNames(body.metricHeaders);

  const rows: ReportRow[] = [];
  for (const row of asArray(body.rows)) {
    if (!isRecord(row)) continue;
    const dimensions = asArray(row.dimensionValues).map((value) =>
      isRecord(value) ? String(value.value ?? '') : String(value ?? ''),
    );
    const metricValues = asArray(row.metricValues).map((value) =>
      toNumber(isRecord(value) ? value.value : value),
    );
    const metrics: Record<string, number> = {};
    metricHeaders.forEach((name, index) => {
      metrics[name] = metricValues[index] ?? 0;
    });
    rows.push({ dimensions, metrics });
  }

  const totals: Record<string, number> = {};
  const totalRow = asArray(body.totals)[0];
  if (isRecord(totalRow)) {
    const values = asArray(totalRow.metricValues).map((value) =>
      toNumber(isRecord(value) ? value.value : value),
    );
    metricHeaders.forEach((name, index) => {
      totals[name] = values[index] ?? 0;
    });
  } else {
    // Some responses omit `totals`; summing rows is the correct fallback for
    // every metric here except rates, which are recomputed by the caller.
    for (const name of metricHeaders) {
      totals[name] = rows.reduce((acc, row) => acc + (row.metrics[name] ?? 0), 0);
    }
  }

  void dimensionHeaders;
  return {
    rows,
    totals,
    unavailableMetrics: [],
    currency: typeof body.currencyCode === 'string' ? body.currencyCode : 'USD',
  };
}

function unwrap(raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) return {};
  if (Array.isArray(raw.rows) || Array.isArray(raw.metricHeaders)) return raw;
  for (const key of ['data', 'result', 'response_data', 'report']) {
    const value = raw[key];
    if (isRecord(value) && (Array.isArray(value.rows) || Array.isArray(value.metricHeaders))) {
      return value;
    }
  }
  return raw;
}

function headerNames(value: unknown): string[] {
  return asArray(value).map((header) =>
    isRecord(header) ? String(header.name ?? '') : String(header ?? ''),
  );
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Flatten GA4's property discovery response.
 *
 * `accountSummaries.list` is the only Admin API call that enumerates
 * properties, and it nests them one level down:
 *
 *   { accountSummaries: [ { name: "accountSummaries/1",
 *                           propertySummaries: [ { property: "properties/2" } ] } ] }
 *
 * Reading the outer array directly yields account records whose `name` is
 * `accountSummaries/1`, which would surface as a bogus property id. When a
 * response carries `propertySummaries`, those are the properties; otherwise the
 * payload is already a flat list and is passed through unchanged.
 */
export function flattenPropertySummaries(raw: unknown): unknown[] {
  const top = extractArray(isRecord(raw) && raw.accountSummaries ? raw.accountSummaries : raw);
  const nested = top.filter(isRecord).flatMap((entry) => asArray(entry.propertySummaries));
  return nested.length > 0 ? nested : top;
}

function toNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? 0));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Read a metric by logical name, trying each alias the property might use. */
export function readMetric(
  metrics: Readonly<Record<string, number>>,
  logicalName: keyof typeof METRIC_ALIASES,
): number {
  for (const alias of METRIC_ALIASES[logicalName] ?? []) {
    const value = metrics[alias];
    if (typeof value === 'number') return value;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Dataset assembly
// ---------------------------------------------------------------------------

export function buildAnalyticsDataset(input: {
  range: DateRange;
  landingPages: ReportResult;
  channels: ReportResult;
  collectedAt: string;
  conversionEvents?: readonly string[];
}): AnalyticsDataset {
  const collectedAt = input.collectedAt;

  const organicLandingPages: LandingPageAnalytics[] = input.landingPages.rows
    .map((row) => {
      const sessions = readMetric(row.metrics, 'sessions');
      const engagedSessions = readMetric(row.metrics, 'engagedSessions');
      return {
        path: toPath(row.dimensions[0] ?? '/'),
        sessions,
        users: readMetric(row.metrics, 'users'),
        engagedSessions,
        engagementRate: row.metrics.engagementRate ?? ratio(engagedSessions, sessions),
        averageEngagementTime: round(
          ratio(readMetric(row.metrics, 'averageEngagementTime'), sessions),
          1,
        ),
        conversions: readMetric(row.metrics, 'conversions'),
        revenue: round(readMetric(row.metrics, 'revenue'), 2),
        provenance: provenance('runReport[landingPage]', collectedAt),
      };
    })
    .filter((page) => page.sessions > 0);

  const channels: ChannelAnalytics[] = input.channels.rows.map((row) => ({
    channel: row.dimensions[0] ?? 'Unassigned',
    sessions: readMetric(row.metrics, 'sessions'),
    conversions: readMetric(row.metrics, 'conversions'),
    revenue: round(readMetric(row.metrics, 'revenue'), 2),
  }));

  // Site totals come from the organic landing-page report so that every number
  // in the report describes the same population: organic search.
  const sessions = organicLandingPages.reduce((acc, page) => acc + page.sessions, 0);
  const engagedSessions = organicLandingPages.reduce((acc, page) => acc + page.engagedSessions, 0);
  const totals: AnalyticsTotals = {
    sessions,
    users: organicLandingPages.reduce((acc, page) => acc + page.users, 0),
    engagedSessions,
    conversions: round(
      organicLandingPages.reduce((acc, page) => acc + page.conversions, 0),
      2,
    ),
    revenue: round(
      organicLandingPages.reduce((acc, page) => acc + page.revenue, 0),
      2,
    ),
  };

  return {
    range: input.range,
    totals,
    organicLandingPages,
    channels,
    currency: input.landingPages.currency || 'USD',
    conversionEvents: input.conversionEvents ?? [],
  };
}

// ---------------------------------------------------------------------------
// API-mode fetching
// ---------------------------------------------------------------------------

export interface AnalyticsProviderOptions {
  readonly client: ComposioClient;
  readonly resolver: ToolResolver;
}

export interface RunReportRequest {
  readonly propertyId: string;
  readonly range: DateRange;
  readonly dimensions: readonly string[];
  readonly metrics: readonly (keyof typeof METRIC_ALIASES)[];
  readonly limit?: number;
  /** Restrict to organic search sessions. */
  readonly organicOnly?: boolean;
  readonly orderByMetric?: string;
}

export class AnalyticsProvider {
  private readonly client: ComposioClient;
  private readonly resolver: ToolResolver;

  constructor(options: AnalyticsProviderOptions) {
    this.client = options.client;
    this.resolver = options.resolver;
  }

  /** GA4 properties visible to the account. Admin API - discovery only. */
  async listProperties(): Promise<{ propertyId: string; displayName?: string }[]> {
    const slug = await this.resolver.resolve('ga4.listProperties');
    const result = await this.client.execute(slug, {});
    const items = flattenPropertySummaries(result.data)
      .filter(isRecord)
      .map((item) => {
        const name = String(item.name ?? item.property ?? '');
        const propertyId = String(item.propertyId ?? name.replace(/^properties\//, ''));
        return {
          propertyId,
          displayName:
            typeof item.displayName === 'string'
              ? item.displayName
              : typeof item.display_name === 'string'
                ? item.display_name
                : undefined,
        };
      })
      .filter((item) => item.propertyId.length > 0);

    if (items.length === 0) {
      throw new SeoError({
        code: 'PROPERTY_NOT_SELECTED',
        message: 'No GA4 properties are visible to the connected Google account.',
        cause:
          'The account may only have access to Universal Analytics properties, which were shut down in 2024, or to no Analytics account at all.',
        remediation:
          'Confirm at https://analytics.google.com that this account can see a GA4 property, then run /seo-connect. SEO analysis still runs on Search Console data alone.',
      });
    }
    return items;
  }

  /**
   * Run a GA4 Data API report, degrading gracefully on rejected metrics.
   *
   * If the property rejects `keyEvents` (or `totalRevenue`, on a non-ecommerce
   * property), the metric is dropped and the report is retried rather than
   * failing. The dropped names are returned so callers can say "revenue is not
   * available on this property" instead of quietly reporting zero.
   */
  async runReport(request: RunReportRequest): Promise<ReportResult> {
    const slug = await this.resolver.resolve('ga4.runReport');
    const property = request.propertyId.startsWith('properties/')
      ? request.propertyId
      : `properties/${request.propertyId}`;

    let metricNames = request.metrics.map((name) => METRIC_ALIASES[name]?.[0] ?? String(name));
    const unavailable: string[] = [];

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const body: Record<string, unknown> = {
        property,
        propertyId: request.propertyId,
        property_id: request.propertyId,
        dateRanges: [{ startDate: request.range.start, endDate: request.range.end }],
        date_ranges: [{ start_date: request.range.start, end_date: request.range.end }],
        dimensions: request.dimensions.map((name) => ({ name })),
        metrics: metricNames.map((name) => ({ name })),
        limit: request.limit ?? 1000,
      };
      if (request.organicOnly) {
        const filter = {
          filter: {
            fieldName: CHANNEL_DIMENSION,
            stringFilter: { matchType: 'EXACT', value: ORGANIC_CHANNEL },
          },
        };
        body.dimensionFilter = filter;
        body.dimension_filter = filter;
      }
      if (request.orderByMetric) {
        const orderBys = [{ metric: { metricName: request.orderByMetric }, desc: true }];
        body.orderBys = orderBys;
        body.order_bys = orderBys;
      }

      try {
        const result = await this.client.execute(slug, body);
        const report = normalizeRunReport(result.data);
        return { ...report, unavailableMetrics: unavailable };
      } catch (error) {
        const rejected = findRejectedMetric(error, metricNames);
        if (!rejected) throw error;
        // Drop the rejected metric and try again with what remains.
        unavailable.push(rejected);
        metricNames = metricNames.filter((name) => name !== rejected);
        const fallback = fallbackAliasFor(rejected);
        if (fallback && !metricNames.includes(fallback)) metricNames.push(fallback);
        if (metricNames.length === 0) throw error;
      }
    }

    throw new SeoError({
      code: 'PROVIDER_ERROR',
      message: 'GA4 rejected every requested metric.',
      cause: `The property refused: ${unavailable.join(', ')}.`,
      remediation:
        'Confirm the GA4 property ID is correct and that the property has collected data. Search Console analysis is unaffected.',
    });
  }
}

/** Extract which metric name GA4 complained about, if any. */
function findRejectedMetric(error: unknown, metrics: readonly string[]): string | null {
  const message = error instanceof Error ? error.message : String(error);
  const detail = error instanceof SeoError ? `${message} ${error.cause ?? ''}` : message;
  const lower = detail.toLowerCase();
  if (!lower.includes('metric') && !lower.includes('field')) return null;
  for (const metric of metrics) {
    if (lower.includes(metric.toLowerCase())) return metric;
  }
  return null;
}

/** The older name for a metric GA4 rejected, if one exists. */
function fallbackAliasFor(metric: string): string | null {
  for (const aliases of Object.values(METRIC_ALIASES)) {
    const index = aliases.indexOf(metric);
    if (index >= 0 && index + 1 < aliases.length) return aliases[index + 1] ?? null;
  }
  return null;
}

export const GA4_DIMENSIONS = {
  landingPage: LANDING_PAGE_DIMENSION,
  channel: CHANNEL_DIMENSION,
} as const;
