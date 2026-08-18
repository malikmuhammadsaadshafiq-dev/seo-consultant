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
import { SeoError } from '../core/errors.js';
import { isRecord, ratio, round, sum, weightedMean } from '../core/util.js';
import { toPath } from '../core/urls.js';
import { extractArray } from './composio.js';
/** GSC caps a single response at 25,000 rows. */
const MAX_ROWS_PER_REQUEST = 25_000;
function provenance(method, collectedAt) {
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
export function normalizeSearchAnalytics(raw) {
    const rows = extractRows(raw);
    const normalized = [];
    for (const row of rows) {
        if (!isRecord(row))
            continue;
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
function extractRows(raw) {
    if (Array.isArray(raw))
        return raw;
    if (!isRecord(raw))
        return [];
    if (Array.isArray(raw.rows))
        return raw.rows;
    const unwrapped = extractArray(raw);
    if (unwrapped.length > 0)
        return unwrapped;
    for (const key of ['data', 'response_data', 'result']) {
        const value = raw[key];
        if (isRecord(value) && Array.isArray(value.rows))
            return value.rows;
    }
    return [];
}
function num(value) {
    const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? 0));
    return Number.isFinite(parsed) ? parsed : 0;
}
/** Aggregate rows into the site-level totals. Position is impression-weighted. */
export function aggregateMetrics(rows) {
    const clicks = sum(rows.map((row) => row.clicks));
    const impressions = sum(rows.map((row) => row.impressions));
    return {
        clicks,
        impressions,
        ctr: ratio(clicks, impressions),
        position: round(weightedMean(rows.map((row) => ({ value: row.position, weight: row.impressions }))), 2),
    };
}
export function toQueryRecords(rows, collectedAt) {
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
export function toPageRecords(rows, collectedAt) {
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
export function toQueryPageRecords(rows, collectedAt) {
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
export function toDimensionSlices(rows) {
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
export function buildSearchDataset(input) {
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
export class SearchConsoleProvider {
    client;
    resolver;
    constructor(options) {
        this.client = options.client;
        this.resolver = options.resolver;
    }
    /** Properties the authorized account can read. */
    async listSites() {
        const slug = await this.resolver.resolve('gsc.listSites');
        const result = await this.client.execute(slug, {});
        const entries = extractSiteEntries(result.data);
        if (entries.length === 0) {
            throw new SeoError({
                code: 'PROPERTY_NOT_SELECTED',
                message: 'The connected Google account has no Search Console properties.',
                cause: 'Either the account has never been granted access to a property, or a different Google account was authorized.',
                remediation: 'Verify at https://search.google.com/search-console that this account can see the property, then run /seo-connect to re-authorize with the right account.',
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
    async searchAnalytics(request) {
        const slug = await this.resolver.resolve('gsc.searchAnalytics');
        const limit = Math.min(request.rowLimit ?? MAX_ROWS_PER_REQUEST, MAX_ROWS_PER_REQUEST);
        const collected = [];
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
            if (rows.length < limit)
                break;
            startRow += rows.length;
            // Safety valve: 100k rows is far beyond what any analysis here needs.
            if (startRow >= 100_000)
                break;
        }
        return collected;
    }
    /** Indexing status for a single URL. Returns null when unsupported. */
    async inspectUrl(siteUrl, url) {
        try {
            const slug = await this.resolver.resolve('gsc.inspectUrl');
            const result = await this.client.execute(slug, {
                siteUrl,
                site_url: siteUrl,
                inspectionUrl: url,
                inspection_url: url,
            });
            return isRecord(result.data) ? result.data : null;
        }
        catch {
            // URL Inspection is heavily quota-limited and not present in every
            // toolkit build. It enriches the technical audit but never gates it.
            return null;
        }
    }
}
/** Google returns `{ siteEntry: [{ siteUrl, permissionLevel }] }`. */
function extractSiteEntries(raw) {
    const candidates = [];
    if (isRecord(raw)) {
        if (Array.isArray(raw.siteEntry))
            candidates.push(...raw.siteEntry);
        else if (isRecord(raw.data) && Array.isArray(raw.data.siteEntry)) {
            candidates.push(...raw.data.siteEntry);
        }
    }
    if (candidates.length === 0)
        candidates.push(...extractArray(raw));
    return candidates
        .filter(isRecord)
        .map((entry) => ({
        siteUrl: String(entry.siteUrl ?? entry.site_url ?? ''),
        permissionLevel: typeof entry.permissionLevel === 'string'
            ? entry.permissionLevel
            : typeof entry.permission_level === 'string'
                ? entry.permission_level
                : undefined,
    }))
        .filter((entry) => entry.siteUrl.length > 0);
}
//# sourceMappingURL=search-console.js.map