/**
 * Page performance provider (optional capability).
 *
 * Uses Google's PageSpeed Insights API, which returns both lab (Lighthouse)
 * and field (Chrome UX Report) data. Field data is preferred wherever it
 * exists: Core Web Vitals as Google actually assesses them come from real user
 * measurements, not a synthetic lab run, and the two routinely disagree.
 *
 * PSI works without an API key at low volume. A key raises the quota and is
 * read from configuration when present. Because only a handful of the highest
 * traffic URLs are ever tested, the unkeyed quota is usually sufficient.
 */

import type { PagePerformanceRecord, PerformanceDataset, Provenance } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import { isRecord, round, sleep } from '../core/util.js';
import type { FetchLike } from './composio.js';

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

export interface PerformanceProviderOptions {
  readonly apiKey?: string;
  readonly logger: Logger;
  readonly fetch?: FetchLike;
  readonly timeoutMs?: number;
}

function provenance(collectedAt: string, fieldData: boolean): Provenance {
  return {
    source: 'psi',
    confidence: 'observed',
    collectedAt,
    method: fieldData ? 'pagespeed.field(CrUX)' : 'pagespeed.lab(Lighthouse)',
    assumptions: fieldData
      ? undefined
      : ['Lab data from a single simulated run; real-user metrics may differ.'],
  };
}

/** Parse a PSI v5 response into a normalized record. */
export function normalizePageSpeed(
  raw: unknown,
  options: { url: string; strategy: 'mobile' | 'desktop'; collectedAt: string },
): PagePerformanceRecord | null {
  if (!isRecord(raw)) return null;

  const lighthouse = isRecord(raw.lighthouseResult) ? raw.lighthouseResult : undefined;
  const categories =
    lighthouse && isRecord(lighthouse.categories) ? lighthouse.categories : undefined;
  const perfCategory =
    categories && isRecord(categories.performance) ? categories.performance : undefined;
  const rawScore = typeof perfCategory?.score === 'number' ? perfCategory.score : undefined;

  // Field data, when Chrome has enough real-user samples for this URL.
  const loadingExperience = isRecord(raw.loadingExperience) ? raw.loadingExperience : undefined;
  const fieldMetrics =
    loadingExperience && isRecord(loadingExperience.metrics)
      ? loadingExperience.metrics
      : undefined;

  const fieldLcp = percentile(fieldMetrics?.LARGEST_CONTENTFUL_PAINT_MS);
  const fieldInp = percentile(fieldMetrics?.INTERACTION_TO_NEXT_PAINT);
  const fieldCls = percentile(fieldMetrics?.CUMULATIVE_LAYOUT_SHIFT_SCORE);
  const hasFieldData = fieldLcp !== undefined || fieldInp !== undefined;

  const audits = lighthouse && isRecord(lighthouse.audits) ? lighthouse.audits : undefined;
  const labLcp = auditValue(audits?.['largest-contentful-paint']);
  const labCls = auditValue(audits?.['cumulative-layout-shift']);

  return {
    url: options.url,
    strategy: options.strategy,
    performanceScore: rawScore === undefined ? undefined : Math.round(rawScore * 100),
    lcpMs: fieldLcp ?? (labLcp === undefined ? undefined : Math.round(labLcp)),
    inpMs: fieldInp,
    // CrUX reports CLS scaled by 100; Lighthouse reports it unscaled.
    cls:
      fieldCls === undefined
        ? labCls === undefined
          ? undefined
          : round(labCls, 3)
        : round(fieldCls / 100, 3),
    fieldData: hasFieldData,
    provenance: provenance(options.collectedAt, hasFieldData),
  };
}

function percentile(metric: unknown): number | undefined {
  if (!isRecord(metric)) return undefined;
  const value = metric.percentile;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function auditValue(audit: unknown): number | undefined {
  if (!isRecord(audit)) return undefined;
  const value = audit.numericValue;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export class PerformanceProvider {
  private readonly apiKey?: string;
  private readonly logger: Logger;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(options: PerformanceProviderOptions) {
    this.apiKey = options.apiKey;
    this.logger = options.logger;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? 60_000;
  }

  /**
   * Test a small set of URLs.
   *
   * Requests are issued sequentially with a pause between them: PSI is slow
   * (10-30s per URL) and aggressively rate-limits parallel callers. Individual
   * failures are logged and skipped so one bad URL cannot fail the audit.
   */
  async measure(
    urls: readonly string[],
    strategy: 'mobile' | 'desktop' = 'mobile',
  ): Promise<PerformanceDataset> {
    const collectedAt = new Date().toISOString();
    const records: PagePerformanceRecord[] = [];

    for (const [index, url] of urls.entries()) {
      if (index > 0) await sleep(1_000);
      try {
        const record = await this.measureOne(url, strategy, collectedAt);
        if (record) records.push(record);
      } catch (error) {
        this.logger.debug(
          `PageSpeed check failed for ${url}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return { collectedAt, records };
  }

  private async measureOne(
    url: string,
    strategy: 'mobile' | 'desktop',
    collectedAt: string,
  ): Promise<PagePerformanceRecord | null> {
    const params = new URLSearchParams({ url, strategy, category: 'performance' });
    if (this.apiKey) params.set('key', this.apiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${PSI_ENDPOINT}?${params.toString()}`, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) {
        this.logger.debug(`PageSpeed returned HTTP ${response.status} for ${url}`);
        return null;
      }
      return normalizePageSpeed(await response.json(), { url, strategy, collectedAt });
    } finally {
      clearTimeout(timer);
    }
  }
}
