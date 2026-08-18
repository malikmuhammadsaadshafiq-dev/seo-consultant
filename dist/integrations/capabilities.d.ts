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
import type { Capability, CapabilityId, CapabilityReport, Site } from '../core/types.js';
import type { Logger } from '../core/logger.js';
import type { ComposioClient } from './composio.js';
export interface CapabilityProbeOptions {
    readonly site: Site;
    readonly client?: ComposioClient;
    readonly logger: Logger;
    /** Skip network probing and infer purely from stored configuration. */
    readonly offline?: boolean;
    /** Provider explicitly selected for backlinks, if any. */
    readonly backlinkProvider?: string;
}
/**
 * Determine what the system can do for this site right now.
 *
 * Probes are best-effort: a probe that throws marks the capability `error`
 * with the reason attached, rather than aborting detection. Knowing that GA4
 * is broken is strictly more useful than failing the whole run.
 */
export declare function detectCapabilities(options: CapabilityProbeOptions): Promise<CapabilityReport>;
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
export declare function reconcileCapabilities(report: CapabilityReport, collected: {
    readonly analytics: boolean;
    readonly crawl: boolean;
    readonly backlinks: boolean;
    readonly performance: boolean;
}): CapabilityReport;
export declare function has(report: CapabilityReport, id: CapabilityId): boolean;
export declare function get(report: CapabilityReport, id: CapabilityId): Capability | undefined;
/** Required capabilities that are not available. Empty means the run can proceed. */
export declare function blockingGaps(report: CapabilityReport): readonly Capability[];
/**
 * One-line explanation of why an analysis was skipped, phrased for a user.
 * This is what turns a silent gap into an honest, actionable message.
 */
export declare function unavailableMessage(report: CapabilityReport, id: CapabilityId): string;
export declare function capabilityLabel(id: CapabilityId): string;
//# sourceMappingURL=capabilities.d.ts.map