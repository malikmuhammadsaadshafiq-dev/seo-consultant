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
import type { CalendarEntry, Site, Snapshot, Workspace } from '../core/types.js';
import { type ToolResolutionCache } from '../integrations/tool-registry.js';
/** Bumped when an on-disk shape changes incompatibly. */
export declare const STATE_VERSION = 1;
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
export declare const DEFAULT_SETTINGS: WorkspaceSettings;
export declare class StateStore {
    private readonly home;
    constructor(home: string);
    get root(): string;
    private get workspacePath();
    private get toolsPath();
    siteDir(siteId: string): string;
    snapshotsDir(siteId: string): string;
    artifactsDir(siteId: string): string;
    loadWorkspace(): Promise<WorkspaceState | null>;
    /** Load the workspace or fail with onboarding instructions. */
    requireWorkspace(): Promise<WorkspaceState>;
    saveWorkspace(state: WorkspaceState): Promise<void>;
    /** Resolve a site by id, falling back to the active site, then a lone site. */
    resolveSite(siteId?: string): Promise<{
        state: WorkspaceState;
        site: Site;
    }>;
    upsertSite(site: Site, makeActive?: boolean): Promise<WorkspaceState>;
    loadToolCache(): Promise<ToolResolutionCache>;
    saveToolCache(cache: ToolResolutionCache): Promise<void>;
    clearToolCache(): Promise<void>;
    /** Snapshot filenames are timestamps, so lexical order is chronological. */
    listSnapshotIds(siteId: string): Promise<string[]>;
    saveSnapshot(snapshot: Snapshot): Promise<void>;
    loadSnapshot(siteId: string, id: string): Promise<Snapshot | null>;
    /** The most recent snapshot, which is the comparison baseline for a run. */
    latestSnapshot(siteId: string): Promise<Snapshot | null>;
    /** The newest `count` snapshots, oldest first - used for trend sparklines. */
    recentSnapshots(siteId: string, count: number): Promise<Snapshot[]>;
    loadCalendar(siteId: string): Promise<CalendarEntry[]>;
    saveCalendar(siteId: string, entries: readonly CalendarEntry[]): Promise<void>;
    loadLedger(siteId: string): Promise<Ledger>;
    saveLedger(siteId: string, ledger: Ledger): Promise<void>;
    writeArtifact(siteId: string, filename: string, contents: string): Promise<string>;
    listArtifacts(siteId: string): Promise<string[]>;
}
//# sourceMappingURL=store.d.ts.map