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
import { emptyResolutionCache } from '../integrations/tool-registry.js';
/** Bumped when an on-disk shape changes incompatibly. */
export const STATE_VERSION = 1;
export const DEFAULT_SETTINGS = {
    maxCrawlPages: 200,
    minImpressions: 50,
};
// ---------------------------------------------------------------------------
// Atomic JSON helpers
// ---------------------------------------------------------------------------
async function ensureDir(path) {
    await mkdir(path, { recursive: true });
}
async function readJson(path) {
    if (!existsSync(path))
        return null;
    try {
        return JSON.parse(await readFile(path, 'utf8'));
    }
    catch (error) {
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
async function writeJson(path, value) {
    await ensureDir(dirname(path));
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    await rename(temporary, path);
}
// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------
export class StateStore {
    home;
    constructor(home) {
        this.home = home;
    }
    get root() {
        return this.home;
    }
    get workspacePath() {
        return join(this.home, 'workspace.json');
    }
    get toolsPath() {
        return join(this.home, 'tools.json');
    }
    siteDir(siteId) {
        return join(this.home, 'sites', siteId);
    }
    snapshotsDir(siteId) {
        return join(this.siteDir(siteId), 'snapshots');
    }
    artifactsDir(siteId) {
        return join(this.siteDir(siteId), 'artifacts');
    }
    // --- Workspace ----------------------------------------------------------
    async loadWorkspace() {
        const state = await readJson(this.workspacePath);
        if (!state)
            return null;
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
    async requireWorkspace() {
        const state = await this.loadWorkspace();
        if (!state) {
            throw new SeoError({
                code: 'NOT_CONNECTED',
                message: 'No SEO workspace has been set up yet.',
                cause: 'This is the first run, so no site or property has been configured.',
                remediation: 'Run `seo-consultant setup` for the full checklist, or /seo-setup in Claude Code. It covers connecting Composio, which is the step most people are missing.',
            });
        }
        return state;
    }
    async saveWorkspace(state) {
        await writeJson(this.workspacePath, { ...state, version: STATE_VERSION });
    }
    /** Resolve a site by id, falling back to the active site, then a lone site. */
    async resolveSite(siteId) {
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
        const targetId = siteId ?? state.activeSiteId ?? (sites.length === 1 ? sites[0]?.id : undefined);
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
    async upsertSite(site, makeActive = true) {
        const existing = await this.loadWorkspace();
        const now = new Date().toISOString();
        const base = existing ?? {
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
        const next = {
            ...base,
            workspace: { ...base.workspace, sites: [...sites, site] },
            activeSiteId: makeActive ? site.id : base.activeSiteId,
        };
        await this.saveWorkspace(next);
        return next;
    }
    // --- Tool resolution cache ----------------------------------------------
    async loadToolCache() {
        return (await readJson(this.toolsPath)) ?? emptyResolutionCache();
    }
    async saveToolCache(cache) {
        await writeJson(this.toolsPath, cache);
    }
    async clearToolCache() {
        if (existsSync(this.toolsPath))
            await rm(this.toolsPath);
    }
    // --- Snapshots ----------------------------------------------------------
    /** Snapshot filenames are timestamps, so lexical order is chronological. */
    async listSnapshotIds(siteId) {
        const dir = this.snapshotsDir(siteId);
        if (!existsSync(dir))
            return [];
        const files = await readdir(dir);
        return files
            .filter((file) => file.endsWith('.json'))
            .map((file) => file.replace(/\.json$/, ''))
            .sort();
    }
    async saveSnapshot(snapshot) {
        const safeId = snapshot.id.replace(/[^\w.-]/g, '_');
        await writeJson(join(this.snapshotsDir(snapshot.siteId), `${safeId}.json`), snapshot);
    }
    async loadSnapshot(siteId, id) {
        const safeId = id.replace(/[^\w.-]/g, '_');
        return readJson(join(this.snapshotsDir(siteId), `${safeId}.json`));
    }
    /** The most recent snapshot, which is the comparison baseline for a run. */
    async latestSnapshot(siteId) {
        const ids = await this.listSnapshotIds(siteId);
        const last = ids.at(-1);
        return last ? this.loadSnapshot(siteId, last) : null;
    }
    /** The newest `count` snapshots, oldest first - used for trend sparklines. */
    async recentSnapshots(siteId, count) {
        const ids = (await this.listSnapshotIds(siteId)).slice(-count);
        const snapshots = [];
        for (const id of ids) {
            const snapshot = await this.loadSnapshot(siteId, id);
            if (snapshot)
                snapshots.push(snapshot);
        }
        return snapshots;
    }
    // --- Calendar -----------------------------------------------------------
    async loadCalendar(siteId) {
        const path = join(this.siteDir(siteId), 'calendar.json');
        return (await readJson(path)) ?? [];
    }
    async saveCalendar(siteId, entries) {
        await writeJson(join(this.siteDir(siteId), 'calendar.json'), entries);
    }
    // --- Ledger -------------------------------------------------------------
    async loadLedger(siteId) {
        const path = join(this.siteDir(siteId), 'ledger.json');
        return (await readJson(path)) ?? { items: {} };
    }
    async saveLedger(siteId, ledger) {
        await writeJson(join(this.siteDir(siteId), 'ledger.json'), ledger);
    }
    // --- Artifacts ----------------------------------------------------------
    async writeArtifact(siteId, filename, contents) {
        const dir = this.artifactsDir(siteId);
        await ensureDir(dir);
        const path = join(dir, filename);
        await writeFile(path, contents, 'utf8');
        return path;
    }
    async listArtifacts(siteId) {
        const dir = this.artifactsDir(siteId);
        if (!existsSync(dir))
            return [];
        return (await readdir(dir)).sort();
    }
}
//# sourceMappingURL=store.js.map