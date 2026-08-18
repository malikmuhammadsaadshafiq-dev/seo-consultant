/**
 * Command implementations.
 *
 * Each command is a small function over an `AppContext`. Two conventions hold
 * throughout:
 *
 *   - `--json` makes stdout a clean machine-readable payload and pushes all
 *     human text to stderr. Skills rely on this to parse results without
 *     scraping formatted output.
 *   - Discovery and mutation are separate commands (`connect --list` then
 *     `connect --gsc ...`). Claude runs the discovery step, shows the user real
 *     choices, then runs the mutation with what they picked. That keeps the
 *     CLI non-interactive and scriptable while the conversation stays natural.
 */

import { relative } from 'node:path';
import type { AppContext } from '../app.js';
import { SeoError, errors } from '../core/errors.js';
import { scheduledRunPlan } from '../core/config.js';
import { style, type Logger } from '../core/logger.js';
import {
  explicitWindow,
  formatRangeLabel,
  initialAuditWindow,
  lastCompleteWeek,
  nextWeekday,
  todayInTimezone,
  trailingWindow,
} from '../core/dates.js';
import type {
  AnalysisResult,
  CalendarStatus,
  CapabilityReport,
  ComparisonWindow,
  RunMode,
  Site,
} from '../core/types.js';
import { formatCompact, formatNumber, round, slugify, take } from '../core/util.js';
import { siteUrlToOrigin, toOrigin } from '../core/urls.js';
import { isSetupComplete, nextStep, setupSteps, type SetupStatus } from '../core/onboarding.js';
import { detectCapabilities, capabilityLabel, has } from '../integrations/capabilities.js';
import { OPERATIONS, type Operation } from '../integrations/tool-registry.js';
import { DEFAULT_SETTINGS, type ScheduleConfig } from '../state/store.js';
import { activeEntries, calendarStats } from '../intelligence/calendar.js';
import { runPipeline, type RunArtifacts } from './pipeline.js';
import { flagBool, flagNumber, flagString, type ParsedArgs } from './args.js';
import { ingestRawFiles, type RawIngestFile, type RawSourceKind } from '../data/collect.js';

export interface CommandContext {
  readonly app: AppContext;
  readonly args: ParsedArgs;
  readonly logger: Logger;
  readonly json: boolean;
}

type CommandResult = Record<string, unknown> | void;

// ---------------------------------------------------------------------------
// connect
// ---------------------------------------------------------------------------

/**
 * Set up (or update) a site.
 *
 * `--list` enumerates what the connected Google account can see. Everything
 * else configures the workspace. Both halves work independently so MCP-mode
 * users — who discover properties through Claude's tool calls rather than this
 * CLI — can still configure the workspace with a single command.
 */
/**
 * Print the setup survey.
 *
 * Deliberately never throws on a missing workspace: this is the one command a
 * brand-new user runs *because* nothing is configured yet, so failing with
 * "no workspace" would recreate the dead end it exists to remove.
 */
export async function commandSetup(context: CommandContext): Promise<CommandResult> {
  const { app, logger } = context;

  const state = await app.store.loadWorkspace();
  const site = state?.workspace.sites[0];
  const snapshots = site ? await app.store.listSnapshotIds(site.id) : [];

  const status: SetupStatus = {
    apiMode: app.apiMode,
    siteConfigured: Boolean(site),
    hasHistory: snapshots.length > 0,
    scheduled: Boolean(state?.schedule),
  };

  const steps = setupSteps(status);
  const mark = { done: style.green('✓'), todo: style.dim('○'), unknown: style.dim('?') };

  logger.heading('SEO Consultant — setup');
  logger.info(style.dim('  Steps marked ? happen inside Claude Code or Composio, where this'));
  logger.info(style.dim('  command cannot see them. It will not guess either way.'));

  for (const step of steps) {
    logger.info('');
    logger.info(`  ${mark[step.state]} ${style.bold(`${step.number}. ${step.title}`)}`);
    logger.info(style.dim(`     ${step.detail}`));
    if (step.action) logger.info(`     ${style.bold(step.action)}`);
  }

  const next = nextStep(steps);
  logger.info('');
  if (isSetupComplete(steps)) {
    logger.success('Setup is complete. Ask for anything — try "how is my SEO doing?"');
  } else if (next) {
    logger.info(`  ${style.bold('Next:')} step ${next.number} — ${next.title}`);
  }

  return { steps, complete: isSetupComplete(steps), next: next?.number ?? null };
}

export async function commandConnect(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;

  if (flagBool(args, 'list')) {
    if (!app.apiMode) {
      throw new SeoError({
        code: 'NOT_CONNECTED',
        message: 'Property discovery over HTTP needs a Composio API key.',
        cause: 'No API key is configured, so this process cannot query Composio directly.',
        remediation:
          'Either add a Composio API key in plugin settings, or let Claude list your properties with the Composio MCP tools and pass the values to `seo-consultant connect --gsc <property> --ga4 <id>`.',
      });
    }

    const searchConsole = await app.searchConsole();
    logger.info('Fetching Search Console properties…');
    const sites = await searchConsole.listSites();

    let properties: { propertyId: string; displayName?: string }[] = [];
    try {
      const analytics = await app.analytics();
      logger.info('Fetching GA4 properties…');
      properties = await analytics.listProperties();
    } catch (error) {
      logger.warn(
        `Could not list GA4 properties — ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    await app.flush();

    if (!context.json) {
      logger.heading('Search Console properties');
      for (const site of sites) {
        logger.info(
          `  ${site.siteUrl}${site.permissionLevel ? style.dim(`  (${site.permissionLevel})`) : ''}`,
        );
      }
      logger.heading('GA4 properties');
      if (properties.length === 0) logger.info(style.dim('  none found'));
      for (const property of properties) {
        logger.info(
          `  ${property.propertyId}${property.displayName ? style.dim(`  ${property.displayName}`) : ''}`,
        );
      }
    }

    return { searchConsoleProperties: sites, ga4Properties: properties };
  }

  // --- Configure ----------------------------------------------------------
  const gsc = flagString(args, 'gsc');
  const ga4 = flagString(args, 'ga4');
  const siteUrlFlag = flagString(args, 'site-url');

  if (!gsc && !siteUrlFlag) {
    throw errors.usage(
      'Nothing to configure.',
      'Pass --gsc <property> (and optionally --ga4 <propertyId> and --site-url <url>), or use --list to see what is available.',
    );
  }

  const url = toOrigin(siteUrlFlag ?? siteUrlToOrigin(gsc ?? ''));
  const id = flagString(args, 'id') ?? slugify(new URL(url).hostname);
  const name = flagString(args, 'name') ?? new URL(url).hostname;

  const existing = (await app.store.loadWorkspace())?.workspace.sites.find(
    (site) => site.id === id,
  );

  const site: Site = {
    id,
    name,
    url,
    gsc: gsc ? { siteUrl: gsc } : existing?.gsc,
    ga4: ga4 ? { propertyId: ga4.replace(/^properties\//, '') } : existing?.ga4,
    commercialPathPatterns:
      flagString(args, 'commercial-paths')
        ?.split(',')
        .map((value) => value.trim()) ?? existing?.commercialPathPatterns,
    currency: flagString(args, 'currency') ?? existing?.currency,
  };

  const state = await app.store.upsertSite(site);

  // Persist optional settings supplied at connect time.
  const backlinkProvider = flagString(args, 'backlink-provider');
  if (backlinkProvider) {
    await app.store.saveWorkspace({
      ...state,
      settings: { ...DEFAULT_SETTINGS, ...state.settings, backlinkProvider },
    });
  }

  const capabilities = await detectCapabilities({
    site,
    client: app.apiMode ? await app.composio() : undefined,
    logger,
    offline: !app.apiMode,
    backlinkProvider: backlinkProvider ?? state.settings.backlinkProvider,
  });
  await app.flush();

  logger.success(`Site "${site.name}" configured.`);
  logger.info(`  Website:        ${site.url}`);
  logger.info(`  Search Console: ${site.gsc?.siteUrl ?? style.dim('not set')}`);
  logger.info(`  GA4 property:   ${site.ga4?.propertyId ?? style.dim('not set')}`);
  logger.info(`  Workspace:      ${app.store.root}`);
  printCapabilities(logger, capabilities);

  return { site, capabilities };
}

// ---------------------------------------------------------------------------
// status
// ---------------------------------------------------------------------------

export async function commandStatus(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { state, site } = await app.store.resolveSite(flagString(args, 'site'));

  const capabilities = await detectCapabilities({
    site,
    client: app.apiMode ? await app.composio() : undefined,
    logger,
    offline: !app.apiMode || flagBool(args, 'offline'),
    backlinkProvider: state.settings.backlinkProvider,
  });

  const snapshots = await app.store.listSnapshotIds(site.id);
  const calendar = await app.store.loadCalendar(site.id);
  const latest = await app.store.latestSnapshot(site.id);
  await app.flush();

  logger.heading(`${site.name}`);
  logger.info(`  Website:        ${site.url}`);
  logger.info(`  Search Console: ${site.gsc?.siteUrl ?? style.dim('not set')}`);
  logger.info(`  GA4 property:   ${site.ga4?.propertyId ?? style.dim('not set')}`);
  logger.info(
    `  Collection:     ${app.apiMode ? 'API mode (scheduled runs enabled)' : 'MCP mode (interactive runs only)'}`,
  );
  logger.info(`  Workspace:      ${app.store.root}`);

  printCapabilities(logger, capabilities);

  logger.heading('History');
  logger.info(`  Snapshots:      ${snapshots.length}`);
  if (latest) {
    logger.info(`  Latest period:  ${formatRangeLabel(latest.window.current)}`);
    logger.info(`  Health score:   ${round(latest.health.score, 0)}/100 (${latest.health.grade})`);
    logger.info(`  Clicks:         ${formatNumber(latest.totals.clicks)}`);
  } else {
    logger.info(style.dim('  No runs yet — run /seo-audit to establish a baseline.'));
  }

  const stats = calendarStats(calendar);
  logger.heading('Content calendar');
  logger.info(
    `  ${stats.IDEA + stats.PLANNED} queued · ${stats.IN_PROGRESS} in progress · ${stats.PUBLISHED + stats.COMPLETED} shipped · ${stats.MONITORING} monitoring · ${stats.DEPRIORITIZED} deprioritized`,
  );

  if (state.schedule) {
    const days = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    logger.heading('Schedule');
    logger.info(
      `  Every ${days[state.schedule.weekday]} at ${state.schedule.time} ${state.schedule.timezone}`,
    );
  }

  return {
    site,
    capabilities,
    snapshots: snapshots.length,
    latest: latest
      ? { window: latest.window, health: latest.health.score, clicks: latest.totals.clicks }
      : null,
    calendar: stats,
    schedule: state.schedule ?? null,
    apiMode: app.apiMode,
  };
}

// ---------------------------------------------------------------------------
// audit / weekly
// ---------------------------------------------------------------------------

export async function commandAudit(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { state, site } = await app.store.resolveSite(flagString(args, 'site'));
  const timezone = state.workspace.timezone || app.config.timezone;

  const mode: RunMode = flagBool(args, 'weekly')
    ? 'weekly'
    : ((flagString(args, 'mode') as RunMode) ?? 'initial');
  const window = resolveWindow(args, timezone, mode);

  logger.heading(`${mode === 'initial' ? 'Initial SEO audit' : 'Weekly SEO run'} — ${site.name}`);
  logger.info(`  Period:   ${formatRangeLabel(window.current)}`);
  logger.info(`  Baseline: ${formatRangeLabel(window.previous)}`);

  const result = await runPipeline({
    app,
    state,
    site,
    mode,
    window,
    logger,
    skipCrawl: flagBool(args, 'no-crawl') || flagBool(args, 'fast'),
    outDir: flagString(args, 'out'),
    performanceSampleSize: flagNumber(args, 'performance-samples', flagBool(args, 'fast') ? 0 : 5),
  });

  printRunSummary(logger, result.analysis, result.artifacts);
  return { analysis: summarizeAnalysis(result.analysis), artifacts: result.artifacts };
}

/** Rebuild the report and dashboard from stored state, with no provider calls. */
export async function commandRender(
  context: CommandContext,
  target: 'report' | 'dashboard',
): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { site } = await app.store.resolveSite(flagString(args, 'site'));

  const artifactDir = app.store.artifactsDir(site.id);
  const { existsSync } = await import('node:fs');
  const { readFile } = await import('node:fs/promises');
  const analysisPath = `${artifactDir}/analysis.json`;

  if (!existsSync(analysisPath)) {
    throw errors.notFound(
      'A previous analysis',
      'Run /seo-audit first — the report and dashboard are rendered from the most recent analysis.',
    );
  }

  const analysis = JSON.parse(await readFile(analysisPath, 'utf8')) as AnalysisResult;
  const history = await app.store.recentSnapshots(site.id, 12);
  const siteName = site.name || site.url;

  if (target === 'dashboard') {
    const { renderDashboard } = await import('../dashboard/render.js');
    const html = renderDashboard({ analysis, siteName, history });
    const path = flagString(args, 'out')
      ? await writeTo(flagString(args, 'out') as string, html)
      : await app.store.writeArtifact(site.id, 'dashboard.html', html);
    logger.success(`Dashboard written to ${path}`);
    return { path };
  }

  const { renderWeeklyReport } = await import('../reporting/weekly-report.js');
  const markdown = renderWeeklyReport({
    analysis,
    siteName,
    detailed: flagBool(args, 'detailed'),
  });
  if (flagBool(args, 'stdout')) {
    logger.out(markdown);
    return;
  }
  const path = flagString(args, 'out')
    ? await writeTo(flagString(args, 'out') as string, markdown)
    : await app.store.writeArtifact(
        site.id,
        `report-${analysis.generatedAt.slice(0, 10)}.md`,
        markdown,
      );
  logger.success(`Report written to ${path}`);
  return { path };
}

async function writeTo(path: string, contents: string): Promise<string> {
  const { writeFile, mkdir } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, 'utf8');
  return path;
}

// ---------------------------------------------------------------------------
// calendar
// ---------------------------------------------------------------------------

const VALID_STATUSES: readonly CalendarStatus[] = [
  'IDEA',
  'PLANNED',
  'IN_PROGRESS',
  'PUBLISHED',
  'UPDATE_REQUIRED',
  'COMPLETED',
  'DEPRIORITIZED',
  'MONITORING',
];

export async function commandCalendar(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { site } = await app.store.resolveSite(flagString(args, 'site'));
  const entries = await app.store.loadCalendar(site.id);

  // `calendar status <id> <STATUS>` — the write path a human uses when they
  // actually start or publish a piece.
  if (args.subcommand === 'status') {
    const id = args.positionals[1];
    const status = args.positionals[2]?.toUpperCase() as CalendarStatus | undefined;

    if (!id || !status || !VALID_STATUSES.includes(status)) {
      throw errors.usage(
        'A calendar id and a valid status are required.',
        `Usage: seo-consultant calendar status <id> <${VALID_STATUSES.join('|')}>`,
      );
    }

    const target = entries.find((entry) => entry.id === id || entry.id.endsWith(id));
    if (!target) {
      throw errors.notFound(
        `Calendar entry "${id}"`,
        'Run `seo-consultant calendar` to list entries with their ids.',
      );
    }

    const now = new Date().toISOString();
    const updated = entries.map((entry) =>
      entry.id === target.id
        ? {
            ...entry,
            status,
            updatedAt: now,
            completedAt: status === 'COMPLETED' || status === 'PUBLISHED' ? now : entry.completedAt,
            history: [
              ...entry.history,
              {
                at: now,
                change: 'status',
                from: entry.status,
                to: status,
                reason: flagString(args, 'reason') ?? 'Set manually.',
              },
            ],
          }
        : entry,
    );

    await app.store.saveCalendar(site.id, updated);
    logger.success(`${target.topic} → ${status}`);
    return { id: target.id, status };
  }

  // Read path.
  const limit = flagNumber(args, 'limit', 15);
  const shown = flagBool(args, 'all') ? entries : activeEntries(entries, limit);
  const stats = calendarStats(entries);

  logger.heading(`Content calendar — ${site.name}`);
  logger.info(
    style.dim(
      `  ${stats.IDEA + stats.PLANNED} queued · ${stats.IN_PROGRESS} in progress · ${stats.PUBLISHED + stats.COMPLETED} shipped · ${stats.MONITORING} monitoring`,
    ),
  );
  logger.info('');

  if (shown.length === 0) {
    logger.info(style.dim('  No entries yet. Run /seo-audit to populate the calendar.'));
  }

  for (const entry of shown) {
    logger.info(
      `  ${priorityMarker(entry.priority)} ${style.bold(entry.action.padEnd(20))} ${entry.topic}`,
    );
    logger.info(
      style.dim(
        `     ${entry.primaryKeyword} · ${entry.status} · due ${entry.recommendedDate} · ${entry.id.slice(-8)}`,
      ),
    );
    logger.info(
      style.dim(`     ${entry.reason.slice(0, 110)}${entry.reason.length > 110 ? '…' : ''}`),
    );
    logger.info('');
  }

  return { entries: shown, stats };
}

// ---------------------------------------------------------------------------
// Read-only inspectors
// ---------------------------------------------------------------------------

type InspectKind = 'opportunities' | 'technical' | 'links' | 'clusters' | 'backlinks';

export async function commandInspect(
  context: CommandContext,
  kind: InspectKind,
): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { site } = await app.store.resolveSite(flagString(args, 'site'));
  const analysis = await loadStoredAnalysis(app, site.id);
  const limit = flagNumber(args, 'limit', 15);

  switch (kind) {
    case 'opportunities': {
      const items = take(analysis.opportunities, limit);
      logger.heading(`Opportunities — ${site.name}`);
      for (const item of items) {
        logger.info(`  ${priorityMarker(item.priority.priority)} ${style.bold(item.title)}`);
        logger.info(style.dim(`     ${item.summary}`));
        if (item.url) logger.info(style.dim(`     ${item.url}`));
        logger.info('');
      }
      if (items.length === 0) logger.info(style.dim('  None found.'));
      return { opportunities: items };
    }

    case 'technical': {
      // "No issues found" and "we never looked" are completely different
      // claims. Reporting a clean bill of health after a run that had no crawl
      // data would be the single most misleading thing this command could say.
      if (!has(analysis.capabilities, 'crawler')) {
        logger.warn('Technical audit unavailable — the last run had no crawl data.');
        logger.info(
          style.dim(
            '  Run /seo-audit without --fast to crawl the site. Technical issues cannot be detected from Search Console data alone.',
          ),
        );
        return { available: false, reason: 'no-crawl-data' };
      }

      const items = take(analysis.technicalIssues, limit);
      logger.heading(`Technical issues — ${site.name}`);
      for (const issue of items) {
        logger.info(`  ${priorityMarker(issue.severity)} ${style.bold(issue.title)}`);
        logger.info(
          style.dim(
            `     ${issue.affectedUrls.length} URLs · ${formatCompact(issue.trafficAtRisk)} clicks at risk · ticket ${issue.ticket.id}`,
          ),
        );
        logger.info(style.dim(`     ${issue.recommendation.slice(0, 110)}`));
        logger.info('');
      }
      if (items.length === 0) logger.success('  No technical issues detected.');
      return { issues: items };
    }

    case 'links': {
      if (!has(analysis.capabilities, 'crawler')) {
        logger.warn('Internal link analysis unavailable — the last run had no crawl data.');
        logger.info(
          style.dim(
            '  Run /seo-audit without --fast. Existing links have to be crawled before new ones can be proposed.',
          ),
        );
        return { available: false, reason: 'no-crawl-data' };
      }

      const items = take(analysis.internalLinks, limit);
      logger.heading(`Internal link opportunities — ${site.name}`);
      for (const link of items) {
        logger.info(
          `  ${priorityMarker(link.priority)} ${link.sourceUrl} ${style.dim('→')} ${style.bold(link.targetUrl)}`,
        );
        logger.info(style.dim(`     anchor: "${link.anchorText}"`));
        logger.info('');
      }
      if (items.length === 0) logger.info(style.dim('  None found.'));
      return { links: items };
    }

    case 'clusters': {
      logger.heading(`Topic clusters — ${site.name}`);
      for (const cluster of take(analysis.clusters, limit)) {
        logger.info(
          `  ${style.bold(cluster.pillar)} ${style.dim(`${formatCompact(cluster.totalImpressions)} impressions · position ${round(cluster.averagePosition, 1)}`)}`,
        );
        for (const spoke of take(cluster.spokes, 6)) {
          const marker = spoke.url ? style.dim('├─') : style.yellow('├─');
          logger.info(
            `  ${marker} ${spoke.topic} ${style.dim(`${formatCompact(spoke.impressions)} impr${spoke.url ? '' : ' · no page'}`)}`,
          );
        }
        if (cluster.gaps.length > 0) {
          logger.info(style.yellow(`     ${cluster.gaps.length} content gaps`));
        }
        logger.info('');
      }
      return { clusters: analysis.clusters };
    }

    case 'backlinks': {
      if (!analysis.backlinks) {
        logger.warn('Backlink analysis unavailable — no backlink provider is connected.');
        logger.info(
          style.dim('  Connect Ahrefs, DataForSEO or Semrush in Composio, then re-run /seo-audit.'),
        );
        return { available: false };
      }
      const backlinks = analysis.backlinks;
      logger.heading(`Backlinks — ${site.name}`);
      logger.info(`  Referring domains: ${formatNumber(backlinks.referringDomains.current)}`);
      logger.info(`  Total backlinks:   ${formatNumber(backlinks.totalBacklinks.current)}`);
      logger.info(`  New domains:       ${backlinks.newDomains.length}`);
      logger.info(`  Lost domains:      ${backlinks.lostDomains.length}`);
      logger.info(`  Broken backlinks:  ${backlinks.brokenBacklinks.length}`);
      return { backlinks };
    }
  }
}

// ---------------------------------------------------------------------------
// ingest (MCP mode)
// ---------------------------------------------------------------------------

const INGEST_KINDS: readonly RawSourceKind[] = [
  'gsc-queries',
  'gsc-pages',
  'gsc-query-pages',
  'gsc-devices',
  'ga4-landing-pages',
  'ga4-channels',
];

/**
 * Fold raw MCP tool output into a full run.
 *
 * This is the no-API-key path: Claude calls the Composio MCP tools in
 * conversation, saves each raw response, and this command normalizes and
 * analyzes them through the identical pipeline API mode uses.
 */
export async function commandIngest(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { state, site } = await app.store.resolveSite(flagString(args, 'site'));
  const timezone = state.workspace.timezone || app.config.timezone;

  const files: RawIngestFile[] = [];
  for (const kind of INGEST_KINDS) {
    const current = flagString(args, kind);
    if (current) files.push({ kind, path: current, period: 'current' });
    const previous = flagString(args, `${kind}-previous`);
    if (previous) files.push({ kind, path: previous, period: 'previous' });
  }

  if (files.length === 0) {
    throw errors.usage(
      'No ingest files were provided.',
      `Pass at least --gsc-queries <file>. Supported: ${INGEST_KINDS.map((kind) => `--${kind}`).join(', ')}, each with an optional --<kind>-previous counterpart.`,
    );
  }

  const mode: RunMode = flagBool(args, 'weekly') ? 'weekly' : 'initial';
  const window = resolveWindow(args, timezone, mode);

  const capabilities = await detectCapabilities({
    site,
    logger,
    offline: true,
    backlinkProvider: state.settings.backlinkProvider,
  });

  const dataset = await ingestRawFiles({ site, window, capabilities, files, logger });

  const result = await runPipeline({
    app,
    state,
    site,
    mode,
    window,
    logger,
    dataset,
    outDir: flagString(args, 'out'),
  });

  printRunSummary(logger, result.analysis, result.artifacts);
  return { analysis: summarizeAnalysis(result.analysis), artifacts: result.artifacts };
}

// ---------------------------------------------------------------------------
// schedule
// ---------------------------------------------------------------------------

/**
 * Record the weekly cadence and print the exact recurring job to create.
 *
 * The job runs as the OS's own cron or Task Scheduler — this project does not
 * build a second scheduler daemon to duplicate infrastructure every machine
 * already has. It must be the OS scheduler and not a Claude Code cloud
 * routine: a routine gets a fresh, empty sandbox on every fire, and this
 * product's entire value is memory between runs — snapshots, resolved/overdue
 * tracking, a calendar that reconciles instead of regenerating. A stateless
 * runner would produce what looks like a normal report every Monday while
 * silently discarding everything that makes it a *weekly* one.
 *
 * The printed command pins `SEO_HOME` explicitly. Interactive runs resolve it
 * through `CLAUDE_PLUGIN_DATA`, which a bare cron entry never has — without
 * the pin, the job would resolve a different, empty workspace and fail with
 * "no site configured" every single week.
 */
export async function commandSchedule(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const { state, site } = await app.store.resolveSite(flagString(args, 'site'));

  const weekday = flagNumber(args, 'weekday', 1);
  const time = flagString(args, 'time') ?? '08:00';
  const timezone =
    flagString(args, 'timezone') ?? (state.workspace.timezone || app.config.timezone);

  if (weekday < 1 || weekday > 7) {
    throw errors.usage(
      '--weekday must be 1 (Monday) through 7 (Sunday).',
      'Example: --weekday 1 for Monday.',
    );
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw errors.usage(`"${time}" is not a valid time.`, 'Use 24-hour HH:MM, for example 08:00.');
  }

  if (flagBool(args, 'clear')) {
    await app.store.saveWorkspace({ ...state, schedule: undefined });
    logger.success('Weekly schedule cleared.');
    return { schedule: null };
  }

  const schedule: ScheduleConfig = {
    weekday,
    time,
    timezone,
    createdAt: new Date().toISOString(),
  };

  await app.store.saveWorkspace({
    ...state,
    workspace: { ...state.workspace, timezone },
    schedule,
  });

  const [hour, minute] = time.split(':');
  const cron = `${Number(minute)} ${Number(hour)} * * ${weekday % 7}`;
  const days = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const plan = scheduledRunPlan(app.store.root, site.id);
  const nextRun = nextWeekday(weekday, todayInTimezone(timezone));

  logger.success(`Weekly SEO run scheduled for every ${days[weekday]} at ${time} ${timezone}.`);
  logger.info('');
  logger.info(`  Workspace: ${plan.home}`);
  logger.info(`  Cron:      ${cron}  ${style.dim(`(${timezone})`)}`);
  logger.info(`  Next run:  ${nextRun.toISOString().slice(0, 10)}`);
  logger.info('');
  logger.info(style.bold('  Create the recurring job with this exact command:'));
  logger.info('');
  logger.info(`    ${style.bold(plan.posixCommand)}  ${style.dim('(cron, launchd)')}`);
  logger.info(`    ${style.bold(plan.windowsCommand)}  ${style.dim('(Task Scheduler)')}`);
  logger.info('');
  logger.info(
    style.dim('  SEO_HOME is pinned explicitly — a scheduled job has no conversation, so it'),
  );
  logger.info(
    style.dim('  cannot resolve the plugin data directory the way an interactive run does.'),
  );
  if (!app.apiMode) {
    logger.info('');
    logger.warn(
      'This job will fail every run without a Composio API key: an unattended job has no conversation to make MCP tool calls from.',
    );
    logger.info(
      style.dim('  Add one in Claude Code plugin settings (Composio API key), or export'),
    );
    logger.info(style.dim("  COMPOSIO_API_KEY in the job's own environment, alongside SEO_HOME."));
  }

  return {
    schedule,
    cron,
    command: plan.command,
    posixCommand: plan.posixCommand,
    windowsCommand: plan.windowsCommand,
    workspace: plan.home,
    nextRun: nextRun.toISOString().slice(0, 10),
  };
}

// ---------------------------------------------------------------------------
// doctor
// ---------------------------------------------------------------------------

/** Diagnose setup problems and re-discover Composio tool slugs. */
export async function commandDoctor(context: CommandContext): Promise<CommandResult> {
  const { app, args, logger } = context;
  const checks: { name: string; ok: boolean; detail: string }[] = [];

  checks.push({
    name: 'Workspace',
    ok: (await app.store.loadWorkspace()) !== null,
    detail: app.store.root,
  });
  checks.push({
    name: 'Composio API key',
    ok: app.apiMode,
    detail: app.apiMode
      ? 'configured — scheduled runs enabled'
      : 'not set — interactive MCP mode only',
  });

  if (flagBool(args, 'refresh-tools')) {
    await app.store.clearToolCache();
    logger.info('Cleared the cached Composio tool resolutions.');
  }

  if (app.apiMode) {
    const resolver = await app.resolver();
    for (const operation of Object.keys(OPERATIONS) as Operation[]) {
      // Only probe the operations that gate a core capability; backlink and
      // crawler toolkits are optional and their absence is not a fault.
      if (!operation.startsWith('gsc.') && !operation.startsWith('ga4.')) continue;
      try {
        const slug = await resolver.resolve(operation);
        checks.push({ name: operation, ok: true, detail: slug });
      } catch (error) {
        checks.push({
          name: operation,
          ok: false,
          detail: error instanceof SeoError ? error.remediation : String(error),
        });
      }
    }
    await app.flush();
  }

  const workspace = await app.store.loadWorkspace();
  if (workspace) {
    for (const site of workspace.workspace.sites) {
      const snapshots = await app.store.listSnapshotIds(site.id);
      checks.push({
        name: `Site: ${site.id}`,
        ok: Boolean(site.gsc?.siteUrl),
        detail: site.gsc?.siteUrl
          ? `${snapshots.length} snapshots stored`
          : 'no Search Console property selected',
      });
    }
  }

  logger.heading('Diagnostics');
  for (const check of checks) {
    const marker = check.ok ? style.green('✓') : style.yellow('!');
    logger.info(`  ${marker} ${check.name.padEnd(24)} ${style.dim(check.detail)}`);
  }

  const failures = checks.filter((check) => !check.ok);
  if (failures.length === 0) {
    logger.info('');
    logger.success('Everything checks out.');
  }

  return { checks, healthy: failures.length === 0 };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function resolveWindow(args: ParsedArgs, timezone: string, mode: RunMode): ComparisonWindow {
  const start = flagString(args, 'start');
  const end = flagString(args, 'end');
  if (start && end) return explicitWindow(start, end);

  const days = flagNumber(args, 'days', 0);
  if (days > 0) return trailingWindow(days, timezone);

  return mode === 'initial' ? initialAuditWindow(timezone) : lastCompleteWeek(timezone);
}

async function loadStoredAnalysis(app: AppContext, siteId: string): Promise<AnalysisResult> {
  const { existsSync } = await import('node:fs');
  const { readFile } = await import('node:fs/promises');
  const path = `${app.store.artifactsDir(siteId)}/analysis.json`;

  if (!existsSync(path)) {
    throw errors.notFound('A previous analysis', 'Run /seo-audit first to generate one.');
  }
  return JSON.parse(await readFile(path, 'utf8')) as AnalysisResult;
}

function printCapabilities(logger: Logger, capabilities: CapabilityReport): void {
  logger.heading('Capabilities');
  for (const capability of capabilities.capabilities) {
    const marker =
      capability.status === 'available'
        ? style.green('✓')
        : capability.required
          ? style.red('✗')
          : style.dim('○');
    const detail =
      capability.status === 'available'
        ? style.dim(capability.provider ?? '')
        : style.dim(capability.reason ?? 'not connected');
    logger.info(`  ${marker} ${capabilityLabel(capability.id).padEnd(20)} ${detail}`);
  }
  if (capabilities.degraded.length > 0) {
    logger.info('');
    logger.info(style.dim(`  Unavailable: ${capabilities.degraded.join(', ')}`));
  }
}

function printRunSummary(logger: Logger, analysis: AnalysisResult, artifacts: RunArtifacts): void {
  const { health, performance } = analysis;

  logger.info('');
  logger.heading('Results');
  logger.info(
    `  SEO health:  ${style.bold(`${round(health.score, 0)}/100`)} (${health.grade})${health.delta !== null ? style.dim(`  ${health.delta >= 0 ? '+' : ''}${round(health.delta, 1)} vs last run`) : ''}`,
  );
  logger.info(
    `  Clicks:      ${formatNumber(performance.clicks.current)}${performance.clicks.deltaPct !== null ? style.dim(`  ${performance.clicks.deltaPct >= 0 ? '+' : ''}${performance.clicks.deltaPct}%`) : ''}`,
  );
  logger.info(
    `  Impressions: ${formatNumber(performance.impressions.current)}${performance.impressions.deltaPct !== null ? style.dim(`  ${performance.impressions.deltaPct >= 0 ? '+' : ''}${performance.impressions.deltaPct}%`) : ''}`,
  );
  logger.info(
    `  Findings:    ${analysis.opportunities.length} opportunities · ${analysis.technicalIssues.length} technical · ${analysis.internalLinks.length} link ideas`,
  );

  if (analysis.topPriorities.length > 0) {
    logger.heading('Top priorities');
    analysis.topPriorities.forEach((opportunity, index) => {
      logger.info(`  ${index + 1}. ${style.bold(opportunity.title)}`);
      logger.info(style.dim(`     ${opportunity.summary.slice(0, 120)}`));
    });
  }

  logger.heading('Artifacts');
  const cwd = process.cwd();
  for (const [label, path] of Object.entries(artifacts)) {
    const shown = path.startsWith(cwd) ? relative(cwd, path) : path;
    logger.info(`  ${label.padEnd(18)} ${style.dim(shown)}`);
  }
}

/** Compact JSON payload for `--json`, avoiding a multi-megabyte dump. */
function summarizeAnalysis(analysis: AnalysisResult): Record<string, unknown> {
  return {
    siteUrl: analysis.siteUrl,
    mode: analysis.mode,
    window: analysis.window,
    generatedAt: analysis.generatedAt,
    health: {
      score: analysis.health.score,
      grade: analysis.health.grade,
      delta: analysis.health.delta,
      categories: analysis.health.categories.map((category) => ({
        id: category.id,
        score: category.score,
        measured: category.measured,
      })),
    },
    performance: analysis.performance,
    counts: {
      opportunities: analysis.opportunities.length,
      technicalIssues: analysis.technicalIssues.length,
      internalLinks: analysis.internalLinks.length,
      clusters: analysis.clusters.length,
      calendar: analysis.calendar.length,
    },
    topPriorities: analysis.topPriorities.map((opportunity) => ({
      title: opportunity.title,
      summary: opportunity.summary,
      priority: opportunity.priority.priority,
      url: opportunity.url,
      query: opportunity.query,
      action: opportunity.action.type,
    })),
    changes: {
      wins: analysis.changes.wins.length,
      losses: analysis.changes.losses.length,
      newOpportunities: analysis.changes.newOpportunities.length,
      resolved: analysis.changes.resolvedIssues.length,
      overdue: analysis.changes.overdue.length,
    },
    degraded: analysis.capabilities.degraded,
  };
}

function priorityMarker(priority: string): string {
  switch (priority) {
    case 'critical':
      return style.red('●');
    case 'high':
      return style.yellow('●');
    case 'medium':
      return style.blue('●');
    default:
      return style.dim('●');
  }
}
