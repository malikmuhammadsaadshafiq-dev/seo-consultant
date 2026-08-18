/**
 * Logical operation -> Composio tool slug resolution.
 *
 * The problem this solves: Composio's tool catalog is versioned independently
 * of this plugin. A slug hardcoded today can be renamed tomorrow, and the
 * failure surfaces as an opaque 404 inside an unattended Monday-morning run.
 *
 * The strategy:
 *   1. Try known-good candidate slugs in order (zero network cost when a hit).
 *   2. On miss, fetch the live toolkit catalog and score every tool against the
 *      operation's keywords, picking the best match above a threshold.
 *   3. Persist the resolution so discovery is paid once, not per run.
 *
 * `seo-consultant doctor --refresh-tools` clears the cache and re-discovers,
 * which is the documented fix whenever a provider call starts 404ing.
 *
 * The first candidate for each Google operation was verified against a live
 * Composio account on 2026-08-18, so the common path resolves without a
 * catalog lookup. The remaining candidates are kept as fallbacks in case
 * Composio reverts to an older naming scheme.
 */

import { SeoError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';
import type { ComposioClient, ComposioToolDescriptor } from './composio.js';

/** Every provider capability this plugin needs, named independently of vendors. */
export type Operation =
  | 'gsc.listSites'
  | 'gsc.searchAnalytics'
  | 'gsc.inspectUrl'
  | 'gsc.listSitemaps'
  | 'ga4.runReport'
  | 'ga4.listAccounts'
  | 'ga4.listProperties'
  | 'crawl.scrape'
  | 'crawl.map'
  | 'backlinks.list'
  | 'backlinks.referringDomains';

export interface OperationSpec {
  readonly operation: Operation;
  readonly toolkit: string;
  /** Tried in order before any network discovery happens. */
  readonly candidates: readonly string[];
  /** Tokens that must appear in a discovered slug for it to be considered. */
  readonly required: readonly string[];
  /**
   * Treat `required` as "any of" rather than "all of". Needed where one
   * provider tool serves an operation named after a different noun — GA4's
   * account-summaries call is how you enumerate properties.
   */
  readonly matchAnyRequired?: boolean;
  /** Tokens that raise a candidate's score. */
  readonly preferred: readonly string[];
  /** Tokens that disqualify a candidate outright. */
  readonly excluded: readonly string[];
  readonly description: string;
}

/**
 * Toolkit slugs as published by Composio.
 *
 * These are the underscored forms, verified against a live account: the
 * connection manager reports `toolkit: "google_search_console"`, and Composio's
 * own catalog page is published at /toolkits/google_search_console. The
 * concatenated spellings (`googlesearchconsole`) match no toolkit and silently
 * degrade both catalog discovery and the connection check, which reports a
 * connected provider as unavailable.
 */
export const TOOLKITS = {
  searchConsole: 'google_search_console',
  analytics: 'google_analytics',
  firecrawl: 'firecrawl',
  ahrefs: 'ahrefs',
} as const;

export const OPERATIONS: Record<Operation, OperationSpec> = {
  'gsc.listSites': {
    operation: 'gsc.listSites',
    toolkit: TOOLKITS.searchConsole,
    candidates: [
      'GOOGLE_SEARCH_CONSOLE_LIST_SITES',
      'GOOGLESEARCHCONSOLE_LIST_SITES',
      'GOOGLESEARCHCONSOLE_SITES_LIST',
    ],
    required: ['site'],
    preferred: ['list'],
    excluded: ['sitemap', 'add', 'delete', 'submit'],
    description: 'List Search Console properties the account can read',
  },
  'gsc.searchAnalytics': {
    operation: 'gsc.searchAnalytics',
    toolkit: TOOLKITS.searchConsole,
    candidates: [
      'GOOGLE_SEARCH_CONSOLE_SEARCH_ANALYTICS_QUERY',
      'GOOGLESEARCHCONSOLE_QUERY_SEARCH_ANALYTICS',
      'GOOGLESEARCHCONSOLE_SEARCH_ANALYTICS_QUERY',
      'GOOGLESEARCHCONSOLE_GET_SEARCH_ANALYTICS',
    ],
    required: ['analytic'],
    preferred: ['query', 'search'],
    excluded: ['sitemap', 'inspect'],
    description: 'Query clicks / impressions / CTR / position by dimension',
  },
  'gsc.inspectUrl': {
    operation: 'gsc.inspectUrl',
    toolkit: TOOLKITS.searchConsole,
    candidates: [
      'GOOGLE_SEARCH_CONSOLE_INSPECT_URL',
      'GOOGLESEARCHCONSOLE_INSPECT_URL',
      'GOOGLESEARCHCONSOLE_URL_INSPECTION',
    ],
    required: ['inspect'],
    preferred: ['url', 'index'],
    excluded: [],
    description: 'Inspect indexing status for a single URL',
  },
  'gsc.listSitemaps': {
    operation: 'gsc.listSitemaps',
    toolkit: TOOLKITS.searchConsole,
    candidates: [
      'GOOGLE_SEARCH_CONSOLE_LIST_SITEMAPS',
      'GOOGLESEARCHCONSOLE_LIST_SITEMAPS',
      'GOOGLESEARCHCONSOLE_SITEMAPS_LIST',
    ],
    required: ['sitemap'],
    preferred: ['list'],
    excluded: ['submit', 'delete'],
    description: 'List submitted sitemaps and their status',
  },
  'ga4.runReport': {
    operation: 'ga4.runReport',
    toolkit: TOOLKITS.analytics,
    candidates: [
      'GOOGLE_ANALYTICS_RUN_REPORT',
      'GOOGLEANALYTICS_RUN_REPORT',
      'GOOGLEANALYTICS_DATA_RUN_REPORT',
      'GOOGLEANALYTICS_BATCH_RUN_REPORTS',
    ],
    required: ['report'],
    preferred: ['run', 'data'],
    // Guard against binding to the Admin API or realtime endpoints: the brief
    // is explicit that the Data API is the reporting surface.
    excluded: ['realtime', 'audience', 'funnel', 'pivot', 'metadata', 'admin'],
    description: 'GA4 Data API runReport - the primary reporting call',
  },
  // Both discovery operations resolve to the same Admin API call. GA4 exposes
  // no standalone "list properties" tool: `accountSummaries.list` is the only
  // endpoint that enumerates properties, and it nests them under each account.
  // The previous `excluded: ['summary']` disqualified that very tool, so
  // discovery could never succeed.
  'ga4.listAccounts': {
    operation: 'ga4.listAccounts',
    toolkit: TOOLKITS.analytics,
    candidates: [
      'GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES',
      'GOOGLEANALYTICS_LIST_ACCOUNTS',
      'GOOGLE_ANALYTICS_LIST_ACCOUNTS',
    ],
    required: ['account'],
    preferred: ['list', 'summar'],
    excluded: ['link'],
    description: 'GA4 Admin API - discover accounts during onboarding',
  },
  'ga4.listProperties': {
    operation: 'ga4.listProperties',
    toolkit: TOOLKITS.analytics,
    candidates: [
      'GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES',
      'GOOGLEANALYTICS_LIST_PROPERTIES',
      'GOOGLE_ANALYTICS_LIST_PROPERTIES',
      'GOOGLEANALYTICS_ADMIN_LIST_PROPERTIES',
    ],
    required: ['account', 'propert'],
    preferred: ['list', 'summar'],
    excluded: ['stream', 'link'],
    matchAnyRequired: true,
    description: 'GA4 Admin API - discover properties during onboarding',
  },
  'crawl.scrape': {
    operation: 'crawl.scrape',
    toolkit: TOOLKITS.firecrawl,
    candidates: ['FIRECRAWL_SCRAPE_URL', 'FIRECRAWL_SCRAPE', 'FIRECRAWL_EXTRACT'],
    required: ['scrape'],
    preferred: ['url'],
    excluded: ['crawl_status', 'cancel'],
    description: 'Fetch and parse a single URL',
  },
  'crawl.map': {
    operation: 'crawl.map',
    toolkit: TOOLKITS.firecrawl,
    candidates: ['FIRECRAWL_MAP_URLS', 'FIRECRAWL_MAP', 'FIRECRAWL_CRAWL_URLS'],
    required: ['map'],
    preferred: ['url', 'site'],
    excluded: ['status'],
    description: 'Enumerate URLs on a site',
  },
  'backlinks.list': {
    operation: 'backlinks.list',
    toolkit: TOOLKITS.ahrefs,
    candidates: ['AHREFS_GET_BACKLINKS', 'AHREFS_BACKLINKS'],
    required: ['backlink'],
    preferred: ['get', 'list'],
    excluded: ['broken', 'domain'],
    description: 'List backlinks pointing at the site',
  },
  'backlinks.referringDomains': {
    operation: 'backlinks.referringDomains',
    toolkit: TOOLKITS.ahrefs,
    candidates: ['AHREFS_GET_REFERRING_DOMAINS', 'AHREFS_REFERRING_DOMAINS'],
    required: ['refer'],
    preferred: ['domain'],
    excluded: [],
    description: 'List referring domains',
  },
};

/** Persisted between runs so discovery happens at most once per operation. */
export interface ToolResolutionCache {
  readonly resolved: Record<string, string>;
  readonly resolvedAt: Record<string, string>;
}

export function emptyResolutionCache(): ToolResolutionCache {
  return { resolved: {}, resolvedAt: {} };
}

export interface ToolResolverOptions {
  readonly client: ComposioClient;
  readonly logger: Logger;
  readonly cache: ToolResolutionCache;
  /** Called whenever a new resolution is learned, so it can be persisted. */
  readonly onResolve?: (operation: Operation, slug: string) => void;
}

export class ToolResolver {
  private readonly client: ComposioClient;
  private readonly logger: Logger;
  private readonly resolved: Map<string, string>;
  private readonly onResolve?: (operation: Operation, slug: string) => void;

  constructor(options: ToolResolverOptions) {
    this.client = options.client;
    this.logger = options.logger;
    this.resolved = new Map(Object.entries(options.cache.resolved));
    this.onResolve = options.onResolve;
  }

  /** Forget every cached resolution, forcing rediscovery. */
  clear(): void {
    this.resolved.clear();
  }

  snapshot(): ToolResolutionCache {
    const resolved: Record<string, string> = {};
    const resolvedAt: Record<string, string> = {};
    const now = new Date().toISOString();
    for (const [operation, slug] of this.resolved) {
      resolved[operation] = slug;
      resolvedAt[operation] = now;
    }
    return { resolved, resolvedAt };
  }

  async resolve(operation: Operation): Promise<string> {
    const cached = this.resolved.get(operation);
    if (cached) return cached;

    const spec = OPERATIONS[operation];
    const catalog = await this.safeListTools(spec);
    const available = new Set(catalog.map((tool) => tool.slug.toUpperCase()));

    for (const candidate of spec.candidates) {
      if (available.size === 0 || available.has(candidate.toUpperCase())) {
        this.remember(operation, candidate);
        return candidate;
      }
    }

    const discovered = discoverBestMatch(spec, catalog);
    if (discovered) {
      this.logger.debug(`resolved ${operation} -> ${discovered} by catalog discovery`);
      this.remember(operation, discovered);
      return discovered;
    }

    throw new SeoError({
      code: 'CAPABILITY_UNAVAILABLE',
      message: `No Composio tool provides "${spec.description}".`,
      cause: `Searched the "${spec.toolkit}" toolkit and found no tool matching this operation.`,
      remediation:
        catalog.length === 0
          ? `Connect the ${spec.toolkit} toolkit at https://dashboard.composio.dev, then run /seo-connect.`
          : `The ${spec.toolkit} toolkit is connected but does not expose this action. Run \`seo-consultant doctor --refresh-tools\`; if it still fails, the provider may have removed the action.`,
    });
  }

  /**
   * Catalog lookups are advisory: if the catalog endpoint is unavailable we
   * still want to try the candidate slugs rather than fail the whole run.
   */
  private async safeListTools(spec: OperationSpec): Promise<ComposioToolDescriptor[]> {
    try {
      return await this.client.listTools(spec.toolkit);
    } catch (error) {
      this.logger.debug(
        `tool catalog unavailable for ${spec.toolkit}; falling back to candidate slugs`,
      );
      if (error instanceof SeoError && error.code === 'AUTH_FAILED') throw error;
      return [];
    }
  }

  private remember(operation: Operation, slug: string): void {
    this.resolved.set(operation, slug);
    this.onResolve?.(operation, slug);
  }
}

/**
 * Score every catalog tool against the operation and return the best match.
 *
 * Exported for testing: this is the logic that keeps the plugin working
 * through a provider rename, so it needs direct coverage.
 */
export function discoverBestMatch(
  spec: OperationSpec,
  catalog: readonly ComposioToolDescriptor[],
): string | null {
  let best: { slug: string; score: number } | null = null;

  for (const tool of catalog) {
    const haystack = `${tool.slug} ${tool.name ?? ''} ${tool.description ?? ''}`.toLowerCase();
    const slugLower = tool.slug.toLowerCase();

    if (spec.excluded.some((token) => slugLower.includes(token))) continue;
    const requiredMatched = spec.matchAnyRequired
      ? spec.required.some((token) => haystack.includes(token))
      : spec.required.every((token) => haystack.includes(token));
    if (!requiredMatched) continue;

    let score = 1;
    for (const token of spec.preferred) {
      if (slugLower.includes(token)) score += 2;
      else if (haystack.includes(token)) score += 1;
    }
    // Prefer the tersest matching slug: `..._RUN_REPORT` over
    // `..._RUN_REPORT_WITH_EXTENDED_OPTIONS`.
    score += Math.max(0, 3 - slugLower.split('_').length * 0.1);

    if (!best || score > best.score) best = { slug: tool.slug, score };
  }

  return best && best.score >= 2 ? best.slug : null;
}
