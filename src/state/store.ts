/**
 * Persistent workspace state.
 *
 * This is what stops the plugin behaving like a brand new audit every Monday.
 * It holds the workspace configuration, an append-only series of weekly
 * snapshots, the living content calendar, and the open-item ledger that lets
 * the system say "this issue is resolved" or "this recommendation is overdue".
 *
 * Layout on disk:
 *
 *   $SEO_HOME/
 *     workspace.json              workspace + sites + settings
 *     tools.json                  cached Composio tool-slug resolutions
 *     sites/<siteId>/
 *       snapshots/<ISO>.json      immutable weekly snapshots
 *       calendar.json             the persistent content calendar
 *       ledger.json               open/resolved items with first-seen dates
 *       artifacts/                generated dashboards and reports
 *
 * Writes are atomic (write to a temp file, then rename) because a Monday run
 * that is interrupted mid-write must never leave a half-written calendar that
 * silently loses a quarter of a content plan.
 */

import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SeoError } from '../core/errors.js';
import type { CalendarEntry, Site, Snapshot, Workspace } from '../core/types.js';
import { emptyResolutionCache, type ToolResolutionCache } from '../integrations/tool-registry.js';

/** Bumped when an on-disk shape changes incompatibly. */
export const STATE_VERSION = 1;

export interface WorkspaceState {
  readonly version: number;
  readonly workspace: Workspace;
  /** Site id selected by default when a command omits --site. */
  readonly activeSiteId?: string;
  readonly schedule?: ScheduleConfig;
  readonly settings: WorkspaceSettings;
}

export interface WorkspaceSettings {
  /** Backlink vendor slug, when the user has connected one. */
  readonly backlinkProvider?: string;
  /** Hard cap on crawl size, to bound runtime and politeness. */
  readonly maxCrawlPages: number;
  /** Minimum impressions for a query to be considered an opportunity. */
  readonly minImpressions: number;
}

export interface ScheduleConfig {
  /** 1 = Monday .. 7 = Sunday. */
  readonly weekday: number;
  /** `HH:MM`, 24-hour. */
  readonly time: string;
  readonly timezone: string;
  readonly createdAt: string;
  /** Identifier returned by whichever scheduler created the routine. */
  readonly routineId?: string;
}

/** Tracks every open item so state transitions can be detected across runs. */
export interface Ledger {
  readonly items: Record<string, LedgerItem>;
}

export interface LedgerItem {
  readonly id: string;
  readonly kind: 'opportunity' | 'technical-issue' | 'calendar';
  readonly firstSeen: string;
  readonly lastSeen: string;
  readonly status: 'open' | 'resolved';
  readonly resolvedAt?: string;
  /** Priority when first raised, used to judge whether it is overdue. */
  readonly priority?: string;
  readonly title?: string;
}

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  maxCrawlPages: 200,
  minImpressions: 50,
};

// ---------------------------------------------------------------------------
// Atomic JSON helpers
// ---------------------------------------------------------------------------

async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

async function readJson<T>(path: string): Promise<T | null> {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch (error) {
    throw new SeoError({
      code: 'STATE_CORRUPT',
      message: `The state file ${path} could not be read.`,
      cause: 'It is not valid JSON, most likely because a previous run was interrupted mid-write.',
      remediation: `Delete ${path} and re-run. Historical snapshots in the same directory are unaffected.`,
      underlying: error,
    });
  }
}

/**
 * Write JSON atomically.
 *
 * `rename` within a filesystem is atomic, so a reader either sees the previous
 * complete file or the new complete file - never a truncated one.
 */
async function writeJson(path: string, value: unknown): Promise<void> {
  await ensureDir(dirname(path));
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export class StateStore {
  constructor(private readonly home: string) {}

  get root(): string {
    return this.home;
  }

  private get workspacePath(): string {
    return join(this.home, 'workspace.json');
  }

  private get toolsPath(): string {
    return join(this.home, 'tools.json');
  }

  siteDir(siteId: string): string {
    return join(this.home, 'sites', siteId);
  }

  snapshotsDir(siteId: string): string {
    return join(this.siteDir(siteId), 'snapshots');
  }

  artifactsDir(siteId: string): string {
    return join(this.siteDir(siteId), 'artifacts');
  }

  // --- Workspace ----------------------------------------------------------

  async loadWorkspace(): Promise<WorkspaceState | null> {
    const state = await readJson<WorkspaceState>(this.workspacePath);
    if (!state) return null;
    if (state.version > STATE_VERSION) {
      throw new SeoError({
        code: 'STATE_CORRUPT',
        message: 'This workspace was written by a newer version of the SEO plugin.',
        cause: `Found state version ${state.version}; this build understands up to ${STATE_VERSION}.`,
        remediation: 'Update the plugin to the latest version, or start a fresh workspace.',
      });
    }
    return { ...state, settings: { ...DEFAULT_SETTINGS, ...state.settings } };
  }

  /** Load the workspace or fail with onboarding instructions. */
  async requireWorkspace(): Promise<WorkspaceState> {
    const state = await this.loadWorkspace();
    if (!state) {
      throw new SeoError({
        code: 'NOT_CONNECTED',
        message: 'No SEO workspace has been set up yet.',
        cause: 'This is the first run, so no site or property has been configured.',
        remediation:
          'Run `seo-consultant setup` for the full checklist, or /seo-setup in Claude Code. It covers connecting Composio, which is the step most people are missing.',
      });
    }
    return state;
  }

  async saveWorkspace(state: WorkspaceState): Promise<void> {
    await writeJson(this.workspacePath, { ...state, version: STATE_VERSION });
  }

  /** Resolve a site by id, falling back to the active site, then a lone site. */
  async resolveSite(siteId?: string): Promise<{ state: WorkspaceState; site: Site }> {
    const state = await this.requireWorkspace();
    const sites = state.workspace.sites;

    if (sites.length === 0) {
      throw new SeoError({
        code: 'PROPERTY_NOT_SELECTED',
        message: 'The workspace has no sites configured.',
        cause: 'Setup was started but never completed.',
        remediation: 'Run /seo-connect to add a site.',
      });
    }

    const targetId =
      siteId ?? state.activeSiteId ?? (sites.length === 1 ? sites[0]?.id : undefined);
    if (!targetId) {
      throw new SeoError({
        code: 'PROPERTY_AMBIGUOUS',
        message: 'This workspace has multiple sites and none was selected.',
        cause: 'No --site was given and no active site is set.',
        remediation: `Pass --site with one of: ${sites.map((site) => site.id).join(', ')}.`,
      });
    }

    const site = sites.find((candidate) => candidate.id === targetId);
    if (!site) {
      throw new SeoError({
        code: 'NOT_FOUND',
        message: `No site with id "${targetId}" exists in this workspace.`,
        remediation: `Known sites: ${sites.map((candidate) => candidate.id).join(', ')}.`,
      });
    }
    return { state, site };
  }

  async upsertSite(site: Site, makeActive = true): Promise<WorkspaceState> {
    const existing = await this.loadWorkspace();
    const now = new Date().toISOString();
    const base: WorkspaceState = existing ?? {
      version: STATE_VERSION,
      workspace: {
        id: 'default',
        name: 'Default workspace',
        createdAt: now,
        sites: [],
        timezone: 'Asia/Karachi',
      },
      settings: DEFAULT_SETTINGS,
    };

    const sites = base.workspace.sites.filter((candidate) => candidate.id !== site.id);
    const next: WorkspaceState = {
      ...base,
      workspace: { ...base.workspace, sites: [...sites, site] },
      activeSiteId: makeActive ? site.id : base.activeSiteId,
    };
    await this.saveWorkspace(next);
    return next;
  }

  // --- Tool resolution cache ----------------------------------------------

  async loadToolCache(): Promise<ToolResolutionCache> {
    return (await readJson<ToolResolutionCache>(this.toolsPath)) ?? emptyResolutionCache();
  }

  async saveToolCache(cache: ToolResolutionCache): Promise<void> {
    await writeJson(this.toolsPath, cache);
  }

  async clearToolCache(): Promise<void> {
    if (existsSync(this.toolsPath)) await rm(this.toolsPath);
  }

  // --- Snapshots ----------------------------------------------------------

  /** Snapshot filenames are timestamps, so lexical order is chronological. */
  async listSnapshotIds(siteId: string): Promise<string[]> {
    const dir = this.snapshotsDir(siteId);
    if (!existsSync(dir)) return [];
    const files = await readdir(dir);
    return files
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.replace(/\.json$/, ''))
      .sort();
  }

  async saveSnapshot(snapshot: Snapshot): Promise<void> {
    const safeId = snapshot.id.replace(/[^\w.-]/g, '_');
    await writeJson(join(this.snapshotsDir(snapshot.siteId), `${safeId}.json`), snapshot);
  }

  async loadSnapshot(siteId: string, id: string): Promise<Snapshot | null> {
    const safeId = id.replace(/[^\w.-]/g, '_');
    return readJson<Snapshot>(join(this.snapshotsDir(siteId), `${safeId}.json`));
  }

  /** The most recent snapshot, which is the comparison baseline for a run. */
  async latestSnapshot(siteId: string): Promise<Snapshot | null> {
    const ids = await this.listSnapshotIds(siteId);
    const last = ids.at(-1);
    return last ? this.loadSnapshot(siteId, last) : null;
  }

  /** The newest `count` snapshots, oldest first - used for trend sparklines. */
  async recentSnapshots(siteId: string, count: number): Promise<Snapshot[]> {
    const ids = (await this.listSnapshotIds(siteId)).slice(-count);
    const snapshots: Snapshot[] = [];
    for (const id of ids) {
      const snapshot = await this.loadSnapshot(siteId, id);
      if (snapshot) snapshots.push(snapshot);
    }
    return snapshots;
  }

  // --- Calendar -----------------------------------------------------------

  async loadCalendar(siteId: string): Promise<CalendarEntry[]> {
    const path = join(this.siteDir(siteId), 'calendar.json');
    return (await readJson<CalendarEntry[]>(path)) ?? [];
  }

  async saveCalendar(siteId: string, entries: readonly CalendarEntry[]): Promise<void> {
    await writeJson(join(this.siteDir(siteId), 'calendar.json'), entries);
  }

  // --- Ledger -------------------------------------------------------------

  async loadLedger(siteId: string): Promise<Ledger> {
    const path = join(this.siteDir(siteId), 'ledger.json');
    return (await readJson<Ledger>(path)) ?? { items: {} };
  }

  async saveLedger(siteId: string, ledger: Ledger): Promise<void> {
    await writeJson(join(this.siteDir(siteId), 'ledger.json'), ledger);
  }

  // --- Artifacts ----------------------------------------------------------

  async writeArtifact(siteId: string, filename: string, contents: string): Promise<string> {
    const dir = this.artifactsDir(siteId);
    await ensureDir(dir);
    const path = join(dir, filename);
    await writeFile(path, contents, 'utf8');
    return path;
  }

  async listArtifacts(siteId: string): Promise<string[]> {
    const dir = this.artifactsDir(siteId);
    if (!existsSync(dir)) return [];
    return (await readdir(dir)).sort();
  }
}
