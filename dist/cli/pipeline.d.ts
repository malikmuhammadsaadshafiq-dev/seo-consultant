/**
 * The end-to-end run pipeline.
 *
 * One function does the whole loop — collect, analyze, persist, render — so
 * that `/seo-audit`, the scheduled Monday routine, and a manual CLI invocation
 * all execute byte-identical logic. Anything a scheduled run does, an
 * interactive run does too.
 *
 * Persistence order matters and is deliberate: artifacts are written first,
 * then the calendar and ledger, then the snapshot last. If the process dies
 * mid-write, the next run simply recomputes from the previous snapshot rather
 * than inheriting a half-updated history.
 */
import type { AnalysisResult, CapabilityReport, ComparisonWindow, RunMode, SeoDataset, Site } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import type { AppContext } from '../app.js';
import type { WorkspaceState } from '../state/store.js';
export interface RunPipelineOptions {
    readonly app: AppContext;
    readonly state: WorkspaceState;
    readonly site: Site;
    readonly mode: RunMode;
    readonly window: ComparisonWindow;
    readonly logger: Logger;
    /** Skip the crawl for a faster run. */
    readonly skipCrawl?: boolean;
    /** Pre-collected dataset (MCP-mode ingestion). Skips provider calls. */
    readonly dataset?: SeoDataset;
    /** Where to write artifacts. Defaults to the site's artifact directory. */
    readonly outDir?: string;
    readonly performanceSampleSize?: number;
}
export interface RunArtifacts {
    readonly dashboard: string;
    readonly report: string;
    readonly calendarCsv: string;
    readonly opportunitiesCsv: string;
    readonly tickets: string;
    readonly briefs: string;
    readonly analysisJson: string;
}
export interface PipelineResult {
    readonly analysis: AnalysisResult;
    readonly artifacts: RunArtifacts;
    readonly capabilities: CapabilityReport;
}
export declare function runPipeline(options: RunPipelineOptions): Promise<PipelineResult>;
//# sourceMappingURL=pipeline.d.ts.map