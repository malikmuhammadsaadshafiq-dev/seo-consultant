/**
 * Google Search Console provider.
 *
 * Answers: "How are people discovering this site through Google Search?"
 *
 * The normalizers are exported separately from the fetching code on purpose.
 * This plugin supports two collection modes:
 *
 *   - API mode  - this module calls Composio directly (used by scheduled runs).
 *   - MCP mode  - Claude calls Composio's MCP tools in-conversation and pipes
 *                 the raw JSON to `seo-consultant ingest`.
 *
 * Both paths call the same `normalizeSearchAnalytics()`, so the two modes can
 * never disagree about what a number means.
 */

import type {
  DateRange,
  DimensionSlice,
  PageRecord,
  Provenance,
  QueryPageRecord,
  QueryRecord,
  SearchDataset,
  SearchMetrics,
} from '../core/types.js';
import { SeoError } from '../core/errors.js';
import { isRecord, ratio, round, sum, weightedMean } from '../core/util.js';
import { toPath } from '../core/urls.js';
import { extractArray, type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';

/** GSC caps a single response at 25,000 rows. */
const MAX_ROWS_PER_REQUEST = 25_000;

export type GscDimension = 'query' | 'page' | 'date' | 'country' | 'device' | 'searchAppearance';

export interface SearchAnalyticsRequest {
  readonly siteUrl: string;
  readonly range: DateRange;
  readonly dimensions: readonly GscDimension[];
  readonly rowLimit?: number;
  readonly type?: 'web' | 'image' | 'video' | 'news' | 'discover' | 'googleNews';
}

/** One row of the GSC search analytics response, already keyed by dimension. */
export interface SearchAnalyticsRow extends SearchMetrics {
  readonly keys: readonly string[];
}

function provenance(method: string, collectedAt: string): Provenance {
  return { source: 'gsc', confidence: 'observed', collectedAt, method };
}

// ---------------------------------------------------------------------------
// Normalization (shared by API mode and MCP mode)
// ---------------------------------------------------------------------------

/**
 * Turn any reasonable shape of a searchAnalytics response into typed rows.
 *
 * Tolerates the raw Google envelope (`{rows:[...]}`), a Composio-wrapped
 * envelope (`{data:{rows:[...]}}`), or a bare array, because the exact
 * wrapping differs between the REST API, the MCP tool, and provider versions.
 */
export function normalizeSearchAnalytics(raw: unknown): SearchAnalyticsRow[] {
  const rows = extractRows(raw);
  const normalized: SearchAnalyticsRow[] = [];

  for (const row of rows) {
    if (!isRecord(row)) continue;
    const keys = Array.isArray(row.keys) ? row.keys.map((key) => String(key)) : [];
    const clicks = num(row.clicks);
    const impressions = num(row.impressions);
    normalized.push({
      keys,
      clicks,
      impressions,
      // GSC always sends ctr, but recompute when absent so the field is never
      // silently zero for a row that clearly has clicks.
      ctr: row.ctr === undefined ? ratio(clicks, impressions) : num(row.ctr),
      position: num(row.position),
    });
  }
  return normalized;
}

function extractRows(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return [];
  if (Array.isArray(raw.rows)) return raw.rows;
  const unwrapped = extractArray(raw);
  if (unwrapped.length > 0) return unwrapped;
  for (const key of ['data', 'response_data', 'result']) {
    const value = raw[key];
    if (isRecord(value) && Array.isArray(value.rows)) return value.rows;
  }
  return [];
}

function num(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? 0));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Aggregate rows into the site-level totals. Position is impression-weighted. */
export function aggregateMetrics(rows: readonly SearchMetrics[]): SearchMetrics {
  const clicks = sum(rows.map((row) => row.clicks));
  const impressions = sum(rows.map((row) => row.impressions));
  return {
    clicks,
    impressions,
    ctr: ratio(clicks, impressions),
    position: round(
      weightedMean(rows.map((row) => ({ value: row.position, weight: row.impressions }))),
      2,
    ),
  };
}

export function toQueryRecords(
  rows: readonly SearchAnalyticsRow[],
  collectedAt: string,
): QueryRecord[] {
  const method = 'searchanalytics.query[query]';
  return rows
    .filter((row) => (row.keys[0] ?? '').length > 0)
    .map((row) => ({
      query: String(row.keys[0]),
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: round(row.position, 2),
      provenance: provenance(method, collectedAt),
    }));
}

export function toPageRecords(
  rows: readonly SearchAnalyticsRow[],
  collectedAt: string,
): PageRecord[] {
  const method = 'searchanalytics.query[page]';
  return rows
    .filter((row) => (row.keys[0] ?? '').length > 0)
    .map((row) => ({
      // Store the canonical path so GSC and GA4 join without further work.
      page: toPath(String(row.keys[0])),
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: round(row.position, 2),
      provenance: provenance(method, collectedAt),
    }));
}

export function toQueryPageRecords(
  rows: readonly SearchAnalyticsRow[],
  collectedAt: string,
): QueryPageRecord[] {
  const method = 'searchanalytics.query[query,page]';
  return rows
    .filter((row) => (row.keys[0] ?? '').length > 0 && (row.keys[1] ?? '').length > 0)
    .map((row) => ({
      query: String(row.keys[0]),
      page: toPath(String(row.keys[1])),
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: round(row.position, 2),
      provenance: provenance(method, collectedAt),
    }));
}

export function toDimensionSlices(rows: readonly SearchAnalyticsRow[]): DimensionSlice[] {
  return rows
    .filter((row) => (row.keys[0] ?? '').length > 0)
    .map((row) => ({
      key: String(row.keys[0]),
      clicks: row.clicks,
      impressions: row.impressions,
      ctr: row.ctr,
      position: round(row.position, 2),
    }));
}

/**
 * Assemble a full `SearchDataset` from the four dimension slices.
 *
 * Totals are computed from the *page* slice rather than the query slice:
 * Google withholds long-tail/anonymized queries, so summing queries
 * understates real traffic, sometimes by 30%+.
 */
export function buildSearchDataset(input: {
  range: DateRange;
  queries: readonly SearchAnalyticsRow[];
  pages: readonly SearchAnalyticsRow[];
  queryPages: readonly SearchAnalyticsRow[];
  devices?: readonly SearchAnalyticsRow[];
  countries?: readonly SearchAnalyticsRow[];
  collectedAt: string;
}): SearchDataset {
  const pages = toPageRecords(input.pages, input.collectedAt);
  const queries = toQueryRecords(input.queries, input.collectedAt);
  const totalsSource = pages.length > 0 ? pages : queries;

  return {
    range: input.range,
    totals: aggregateMetrics(totalsSource),
    queries,
    pages,
    queryPages: toQueryPageRecords(input.queryPages, input.collectedAt),
    byDevice: input.devices ? toDimensionSlices(input.devices) : undefined,
    byCountry: input.countries ? toDimensionSlices(input.countries) : undefined,
  };
}

// ---------------------------------------------------------------------------
// API-mode fetching
// ---------------------------------------------------------------------------

export interface SearchConsoleProviderOptions {
  readonly client: ComposioClient;
  readonly resolver: ToolResolver;
}

export class SearchConsoleProvider {
  private readonly client: ComposioClient;
  private readonly resolver: ToolResolver;

  constructor(options: SearchConsoleProviderOptions) {
    this.client = options.client;
    this.resolver = options.resolver;
  }

  /** Properties the authorized account can read. */
  async listSites(): Promise<{ siteUrl: string; permissionLevel?: string }[]> {
    const slug = await this.resolver.resolve('gsc.listSites');
    const result = await this.client.execute(slug, {});
    const entries = extractSiteEntries(result.data);
    if (entries.length === 0) {
      throw new SeoError({
        code: 'PROPERTY_NOT_SELECTED',
        message: 'The connected Google account has no Search Console properties.',
        cause:
          'Either the account has never been granted access to a property, or a different Google account was authorized.',
        remediation:
          'Verify at https://search.google.com/search-console that this account can see the property, then run /seo-connect to re-authorize with the right account.',
      });
    }
    return entries;
  }

  /**
   * Query search analytics, following pagination until exhausted.
   *
   * `dataState: 'final'` is deliberate - the default includes fresh, unstable
   * rows that would make week-over-week comparisons jitter.
   */
  async searchAnalytics(request: SearchAnalyticsRequest): Promise<SearchAnalyticsRow[]> {
    const slug = await this.resolver.resolve('gsc.searchAnalytics');
    const limit = Math.min(request.rowLimit ?? MAX_ROWS_PER_REQUEST, MAX_ROWS_PER_REQUEST);
    const collected: SearchAnalyticsRow[] = [];
    let startRow = 0;

    for (;;) {
      const result = await this.client.execute(slug, {
        siteUrl: request.siteUrl,
        site_url: request.siteUrl,
        startDate: request.range.start,
        start_date: request.range.start,
        endDate: request.range.end,
        end_date: request.range.end,
        dimensions: [...request.dimensions],
        rowLimit: limit,
        row_limit: limit,
        startRow,
        start_row: startRow,
        type: request.type ?? 'web',
        dataState: 'final',
        data_state: 'final',
      });

      const rows = normalizeSearchAnalytics(result.data);
      collected.push(...rows);
      if (rows.length < limit) break;
      startRow += rows.length;
      // Safety valve: 100k rows is far beyond what any analysis here needs.
      if (startRow >= 100_000) break;
    }

    return collected;
  }

  /** Indexing status for a single URL. Returns null when unsupported. */
  async inspectUrl(siteUrl: string, url: string): Promise<Record<string, unknown> | null> {
    try {
      const slug = await this.resolver.resolve('gsc.inspectUrl');
      const result = await this.client.execute(slug, {
        siteUrl,
        site_url: siteUrl,
        inspectionUrl: url,
        inspection_url: url,
      });
      return isRecord(result.data) ? result.data : null;
    } catch {
      // URL Inspection is heavily quota-limited and not present in every
      // toolkit build. It enriches the technical audit but never gates it.
      return null;
    }
  }
}

/** Google returns `{ siteEntry: [{ siteUrl, permissionLevel }] }`. */
function extractSiteEntries(raw: unknown): { siteUrl: string; permissionLevel?: string }[] {
  const candidates: unknown[] = [];
  if (isRecord(raw)) {
    if (Array.isArray(raw.siteEntry)) candidates.push(...raw.siteEntry);
    else if (isRecord(raw.data) && Array.isArray(raw.data.siteEntry)) {
      candidates.push(...raw.data.siteEntry);
    }
  }
  if (candidates.length === 0) candidates.push(...extractArray(raw));

  return candidates
    .filter(isRecord)
    .map((entry) => ({
      siteUrl: String(entry.siteUrl ?? entry.site_url ?? ''),
      permissionLevel:
        typeof entry.permissionLevel === 'string'
          ? entry.permissionLevel
          : typeof entry.permission_level === 'string'
            ? entry.permission_level
            : undefined,
    }))
    .filter((entry) => entry.siteUrl.length > 0);
}
