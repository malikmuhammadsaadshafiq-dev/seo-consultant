/**
 * Capability detection.
 *
 * Nobody connects every provider. The system therefore asks "what can I
 * actually do right now?" before every run, and each analysis declares the
 * capabilities it needs. A missing optional provider disables exactly one
 * skill and nothing else - one unavailable integration must never break the
 * weekly workflow.
 *
 * Only Search Console is genuinely required: without it there is no search
 * data and there is no SEO analysis to perform.
 */

import type {
  Capability,
  CapabilityId,
  CapabilityReport,
  CapabilityStatus,
  Site,
} from '../core/types.js';
import { toError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';
import type { ComposioClient } from './composio.js';
import { TOOLKITS } from './tool-registry.js';

/** Analyses gated on each capability, named as the user would recognise them. */
const DEPENDENT_ANALYSES: Record<CapabilityId, readonly string[]> = {
  'search-console': [
    'Page-2 keyword opportunities',
    'CTR gap analysis',
    'Content clusters and gaps',
    'Content calendar',
    'Weekly report',
  ],
  analytics: [
    'Traffic and conversion impact',
    'Revenue-weighted prioritization',
    'Engagement quality signals',
  ],
  crawler: [
    'Technical SEO audit',
    'Internal linking recommendations',
    'On-page optimization suggestions',
  ],
  backlinks: ['Backlink intelligence', 'Outreach targets'],
  performance: ['Core Web Vitals scoring'],
};

const REMEDIATION: Record<CapabilityId, string> = {
  'search-console': 'Run /seo-connect and authorize Google Search Console.',
  analytics:
    'Run /seo-connect and authorize Google Analytics 4. Everything except traffic and revenue analysis works without it.',
  crawler:
    'Provide the site URL with /seo-connect. The built-in crawler needs no extra provider; connect Firecrawl only if your site requires JavaScript rendering.',
  backlinks:
    'Connect a backlink provider (Ahrefs, DataForSEO or Semrush) in Composio to enable backlink analysis.',
  performance:
    'No action needed - PageSpeed Insights is used automatically. If it is failing, the site may be unreachable from Google.',
};

export interface CapabilityProbeOptions {
  readonly site: Site;
  readonly client?: ComposioClient;
  readonly logger: Logger;
  /** Skip network probing and infer purely from stored configuration. */
  readonly offline?: boolean;
  /** Provider explicitly selected for backlinks, if any. */
  readonly backlinkProvider?: string;
}

function capability(
  id: CapabilityId,
  status: CapabilityStatus,
  required: boolean,
  extra: { provider?: string; reason?: string } = {},
): Capability {
  return {
    id,
    status,
    required,
    provider: extra.provider,
    reason: extra.reason,
    remediation: status === 'available' ? undefined : REMEDIATION[id],
  };
}

/**
 * Determine what the system can do for this site right now.
 *
 * Probes are best-effort: a probe that throws marks the capability `error`
 * with the reason attached, rather than aborting detection. Knowing that GA4
 * is broken is strictly more useful than failing the whole run.
 */
export async function detectCapabilities(
  options: CapabilityProbeOptions,
): Promise<CapabilityReport> {
  const { site, client, logger, offline } = options;
  const capabilities: Capability[] = [];

  // --- Search Console (required) -------------------------------------------
  if (!site.gsc?.siteUrl) {
    capabilities.push(
      capability('search-console', 'unavailable', true, {
        reason: 'No Search Console property has been selected for this site.',
      }),
    );
  } else if (offline || !client) {
    capabilities.push(
      capability('search-console', 'available', true, { provider: 'Google Search Console' }),
    );
  } else {
    capabilities.push(
      await probe('search-console', true, 'Google Search Console', () =>
        client.isConnected(TOOLKITS.searchConsole),
      ),
    );
  }

  // --- GA4 (optional) ------------------------------------------------------
  if (!site.ga4?.propertyId) {
    capabilities.push(
      capability('analytics', 'unavailable', false, {
        reason: 'No GA4 property has been selected for this site.',
      }),
    );
  } else if (offline || !client) {
    capabilities.push(
      capability('analytics', 'available', false, { provider: 'Google Analytics 4' }),
    );
  } else {
    capabilities.push(
      await probe('analytics', false, 'Google Analytics 4', () =>
        client.isConnected(TOOLKITS.analytics),
      ),
    );
  }

  // --- Crawler (optional, but satisfied by the built-in crawler) -----------
  capabilities.push(
    site.url
      ? capability('crawler', 'available', false, { provider: 'Built-in crawler' })
      : capability('crawler', 'unavailable', false, {
          reason: 'No website URL is configured for this site.',
        }),
  );

  // --- Backlinks (optional) ------------------------------------------------
  if (offline || !client) {
    capabilities.push(
      options.backlinkProvider
        ? capability('backlinks', 'available', false, { provider: options.backlinkProvider })
        : capability('backlinks', 'unavailable', false, {
            reason: 'No backlink data provider is connected.',
          }),
    );
  } else {
    const probed = await probe('backlinks', false, options.backlinkProvider ?? 'Ahrefs', () =>
      client.isConnected(options.backlinkProvider ?? TOOLKITS.ahrefs),
    );
    capabilities.push(
      probed.status === 'available'
        ? probed
        : capability('backlinks', 'unavailable', false, {
            reason: 'No backlink data provider is connected.',
          }),
    );
  }

  // --- Performance (optional, no connection required) ----------------------
  capabilities.push(
    capability('performance', site.url ? 'available' : 'unavailable', false, {
      provider: 'PageSpeed Insights',
      reason: site.url ? undefined : 'No website URL is configured for this site.',
    }),
  );

  const degraded = capabilities
    .filter((item) => item.status !== 'available')
    .flatMap((item) => DEPENDENT_ANALYSES[item.id]);

  logger.debug(`capabilities: ${capabilities.map((c) => `${c.id}=${c.status}`).join(', ')}`);

  return { capabilities, degraded: [...new Set(degraded)] };
}

async function probe(
  id: CapabilityId,
  required: boolean,
  provider: string,
  check: () => Promise<boolean>,
): Promise<Capability> {
  try {
    const connected = await check();
    return connected
      ? capability(id, 'available', required, { provider })
      : capability(id, 'unavailable', required, {
          provider,
          reason: `No active ${provider} connection was found for this account.`,
        });
  } catch (error) {
    return capability(id, 'error', required, {
      provider,
      reason: toError(error).message,
    });
  }
}

/**
 * Downgrade any capability whose data did not actually arrive.
 *
 * Capabilities are detected *before* collection, so they describe intent. What
 * matters downstream is what was really collected: a crawl that was skipped or
 * failed must not leave the report claiming crawl coverage, or a command will
 * cheerfully announce "no technical issues detected" after never having looked.
 *
 * Takes the presence of each dataset slice rather than the dataset itself, so
 * this module stays free of a circular dependency on the domain assembly.
 */
export function reconcileCapabilities(
  report: CapabilityReport,
  collected: {
    readonly analytics: boolean;
    readonly crawl: boolean;
    readonly backlinks: boolean;
    readonly performance: boolean;
  },
): CapabilityReport {
  const present: Partial<Record<CapabilityId, boolean>> = {
    analytics: collected.analytics,
    crawler: collected.crawl,
    backlinks: collected.backlinks,
    performance: collected.performance,
  };

  const capabilities = report.capabilities.map((capability) => {
    const arrived = present[capability.id];
    if (arrived === undefined || arrived || capability.status !== 'available') return capability;
    return {
      ...capability,
      status: 'unavailable' as const,
      reason: `No ${capabilityLabel(capability.id).toLowerCase()} was collected in this run.`,
      remediation: REMEDIATION[capability.id],
    };
  });

  const degraded = capabilities
    .filter((item) => item.status !== 'available')
    .flatMap((item) => DEPENDENT_ANALYSES[item.id]);

  return { capabilities, degraded: [...new Set(degraded)] };
}

// ---------------------------------------------------------------------------
// Queries over a capability report
// ---------------------------------------------------------------------------

export function has(report: CapabilityReport, id: CapabilityId): boolean {
  return report.capabilities.some((item) => item.id === id && item.status === 'available');
}

export function get(report: CapabilityReport, id: CapabilityId): Capability | undefined {
  return report.capabilities.find((item) => item.id === id);
}

/** Required capabilities that are not available. Empty means the run can proceed. */
export function blockingGaps(report: CapabilityReport): readonly Capability[] {
  return report.capabilities.filter((item) => item.required && item.status !== 'available');
}

/**
 * One-line explanation of why an analysis was skipped, phrased for a user.
 * This is what turns a silent gap into an honest, actionable message.
 */
export function unavailableMessage(report: CapabilityReport, id: CapabilityId): string {
  const item = get(report, id);
  if (!item || item.status === 'available') return '';
  const label = capabilityLabel(id);
  return `${label} unavailable — ${item.reason ?? 'not connected'} ${item.remediation ?? ''}`.trim();
}

export function capabilityLabel(id: CapabilityId): string {
  switch (id) {
    case 'search-console':
      return 'Search Console data';
    case 'analytics':
      return 'Analytics data';
    case 'crawler':
      return 'Crawl data';
    case 'backlinks':
      return 'Backlink analysis';
    case 'performance':
      return 'Performance data';
  }
}
