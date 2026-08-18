/**
 * Backlink provider adapter (optional capability).
 *
 * Search Console exposes a limited links report and no third-party vendor is
 * assumed, so backlink analysis is strictly optional. Two rules govern this
 * module, both from the product brief:
 *
 *   1. Never fabricate backlink data. If no provider is connected, the
 *      capability reports itself unavailable and every downstream consumer
 *      skips cleanly. There is no synthetic fallback in the production path.
 *   2. Never call a link "toxic" from a single low authority score. Low DR is
 *      normal for small, legitimate sites. Suspicion requires corroborating
 *      signals, and the confidence level is always surfaced.
 */

import type { BacklinkDataset, BacklinkRecord, Provenance } from '../core/types.js';
import { isRecord } from '../core/util.js';
import { toDomain } from '../core/urls.js';
import { extractArray, type ComposioClient } from './composio.js';
import type { ToolResolver } from './tool-registry.js';

export type BacklinkProviderName = 'ahrefs' | 'dataforseo' | 'semrush' | 'unknown';

function provenance(collectedAt: string, provider: string): Provenance {
  return {
    source: 'backlinks',
    confidence: 'observed',
    collectedAt,
    method: `${provider}.backlinks`,
  };
}

/**
 * Normalize a vendor backlink response.
 *
 * Field names differ per vendor, so each candidate name is tried in turn.
 * Anything that cannot be resolved to a source and target URL is dropped
 * rather than guessed at.
 */
export function normalizeBacklinks(
  raw: unknown,
  options: { provider: string; collectedAt: string },
): BacklinkRecord[] {
  const rows = extractArray(raw);
  const records: BacklinkRecord[] = [];

  for (const row of rows) {
    if (!isRecord(row)) continue;
    const sourceUrl = firstString(row, [
      'url_from',
      'source_url',
      'sourceUrl',
      'from',
      'page_from',
    ]);
    const targetUrl = firstString(row, ['url_to', 'target_url', 'targetUrl', 'to', 'page_to']);
    if (!sourceUrl || !targetUrl) continue;

    records.push({
      sourceUrl,
      sourceDomain: toDomain(
        firstString(row, ['domain_from', 'source_domain', 'sourceDomain']) ?? sourceUrl,
      ),
      targetUrl,
      anchor: firstString(row, ['anchor', 'anchor_text', 'anchorText', 'title']),
      domainRating: firstNumber(row, [
        'domain_rating',
        'domainRating',
        'domain_rank',
        'rank',
        'domain_authority',
      ]),
      firstSeen: firstString(row, ['first_seen', 'firstSeen', 'first_seen_date']),
      lastSeen: firstString(row, ['last_seen', 'lastSeen', 'last_visited']),
      isNofollow: firstBoolean(row, ['nofollow', 'is_nofollow', 'isNofollow']),
      isBroken: firstBoolean(row, ['broken', 'is_broken', 'isBroken', 'is_lost']),
      provenance: provenance(options.collectedAt, options.provider),
    });
  }

  return records;
}

export function buildBacklinkDataset(
  records: readonly BacklinkRecord[],
  options: { provider: string; collectedAt: string; domainRating?: number },
): BacklinkDataset {
  const domains = new Set(records.map((record) => record.sourceDomain));
  return {
    collectedAt: options.collectedAt,
    provider: options.provider,
    referringDomains: domains.size,
    totalBacklinks: records.length,
    records: [...records],
    domainRating: options.domainRating,
  };
}

export interface BacklinkProviderOptions {
  readonly client: ComposioClient;
  readonly resolver: ToolResolver;
  readonly provider: BacklinkProviderName;
}

export class BacklinkProvider {
  private readonly client: ComposioClient;
  private readonly resolver: ToolResolver;
  private readonly provider: BacklinkProviderName;

  constructor(options: BacklinkProviderOptions) {
    this.client = options.client;
    this.resolver = options.resolver;
    this.provider = options.provider;
  }

  async fetch(target: string, limit = 500): Promise<BacklinkDataset> {
    const collectedAt = new Date().toISOString();
    const slug = await this.resolver.resolve('backlinks.list');
    const result = await this.client.execute(slug, {
      target,
      domain: toDomain(target),
      url: target,
      limit,
      mode: 'domain',
    });
    const records = normalizeBacklinks(result.data, { provider: this.provider, collectedAt });
    return buildBacklinkDataset(records, { provider: this.provider, collectedAt });
  }
}

// ---------------------------------------------------------------------------
// Field extraction helpers
// ---------------------------------------------------------------------------

function firstString(row: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return undefined;
}

function firstNumber(row: Record<string, unknown>, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number.parseFloat(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function firstBoolean(row: Record<string, unknown>, keys: readonly string[]): boolean | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const lower = value.toLowerCase();
      if (lower === 'true' || lower === 'yes') return true;
      if (lower === 'false' || lower === 'no') return false;
    }
  }
  return undefined;
}
