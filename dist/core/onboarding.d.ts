/**
 * The setup survey a new user sees.
 *
 * The plugin's hardest step is the one it cannot perform: connecting Composio.
 * Every path used to dead-end at "tell the user to connect Composio and stop",
 * which is not an instruction — it names a task without saying how to do it.
 * This module is the answer to "how", and every surface routes through it so a
 * new user gets the same complete picture wherever they happen to land.
 *
 * One honest limit: the CLI cannot see Claude Code's MCP servers, so it cannot
 * verify that the connector exists. Steps are therefore marked `verifiable`,
 * and an unverifiable step is reported as unknown rather than as done or
 * failed. Claiming a connection we have not observed would be the same class
 * of mistake as inventing a search volume.
 */
/** What we can actually observe about a user's setup. */
export interface SetupStatus {
    /** A Composio API key is present, so this process can call Composio itself. */
    readonly apiMode: boolean;
    /** At least one site has been configured in the workspace. */
    readonly siteConfigured: boolean;
    /** A previous run left a snapshot, so week-over-week comparison is possible. */
    readonly hasHistory: boolean;
    /** A weekly cadence has been recorded. */
    readonly scheduled: boolean;
}
export type StepState = 'done' | 'todo' | 'unknown';
export interface SetupStep {
    readonly number: number;
    readonly title: string;
    readonly state: StepState;
    /** Why this step exists, in one line. */
    readonly detail: string;
    /** The exact thing to run or click. Absent when the step is already done. */
    readonly action?: string;
    /** False when the CLI has no way to observe the outcome. */
    readonly verifiable: boolean;
}
/** Where a user signs up and where the connector lives. */
export declare const COMPOSIO_SIGNUP = "https://composio.dev";
export declare const COMPOSIO_MCP_URL = "https://connect.composio.dev/mcp";
/** The command that adds Composio to Claude Code as an MCP server. */
export declare function composioConnectCommand(apiKey?: string): string;
/**
 * Build the ordered setup checklist for a given observed status.
 *
 * Steps are always returned in full, including completed ones, so a user can
 * see where they are in the sequence rather than only what is left.
 */
export declare function setupSteps(status: SetupStatus): SetupStep[];
/**
 * The step a user should act on next, or undefined when setup is complete.
 *
 * Unverifiable steps are skipped once anything observable has been completed.
 * You do not get a configured property list without a working Composio
 * connection, so a user who has one has necessarily been through steps 1-3.
 * They are still *displayed* as unknown — we did not observe them, and saying
 * otherwise would be a guess — but pointing someone back at "create a Composio
 * account" after they have already used it is noise, not guidance.
 */
export declare function nextStep(steps: readonly SetupStep[]): SetupStep | undefined;
/** True once every step this process can verify has been completed. */
export declare function isSetupComplete(steps: readonly SetupStep[]): boolean;
//# sourceMappingURL=onboarding.d.ts.map