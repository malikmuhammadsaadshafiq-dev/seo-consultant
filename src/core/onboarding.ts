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
export const COMPOSIO_SIGNUP = 'https://composio.dev';
export const COMPOSIO_MCP_URL = 'https://connect.composio.dev/mcp';

/** The command that adds Composio to Claude Code as an MCP server. */
export function composioConnectCommand(apiKey = '<your-composio-api-key>'): string {
  return `claude mcp add --transport http composio ${COMPOSIO_MCP_URL} --headers "X-API-Key:${apiKey}"`;
}

/**
 * Build the ordered setup checklist for a given observed status.
 *
 * Steps are always returned in full, including completed ones, so a user can
 * see where they are in the sequence rather than only what is left.
 */
export function setupSteps(status: SetupStatus): SetupStep[] {
  // Connecting Composio and authorizing Google both happen inside Claude Code
  // and Composio respectively. Neither leaves a trace this process can read,
  // so both are unverifiable — unless an API key is present, which proves the
  // user reached Composio at least far enough to generate one.
  const composioState: StepState = status.apiMode ? 'done' : 'unknown';

  return [
    {
      number: 1,
      title: 'Create a Composio account',
      state: composioState,
      detail:
        'Composio brokers the Google OAuth, so this project never handles a Google token, a client secret, or a callback URL.',
      action: status.apiMode ? undefined : `Sign up at ${COMPOSIO_SIGNUP} and copy your API key.`,
      verifiable: false,
    },
    {
      number: 2,
      title: 'Add Composio as an MCP server',
      state: composioState,
      detail:
        'This is what gives Claude the Search Console and GA4 tools. The CLI cannot see Claude Code’s MCP servers, so it cannot confirm this for you.',
      action: status.apiMode ? undefined : composioConnectCommand(),
      verifiable: false,
    },
    {
      number: 3,
      title: 'Authorize Google',
      state: composioState,
      detail:
        'Composio returns an authorization link the first time a Google tool is used. Open it and grant access to Search Console and Analytics.',
      action: status.apiMode
        ? undefined
        : 'Open the link Composio returns on first use, then approve both Search Console and Analytics.',
      verifiable: false,
    },
    {
      number: 4,
      title: 'Select your properties',
      state: status.siteConfigured ? 'done' : 'todo',
      detail: 'Pick which Search Console property and GA4 property this workspace analyzes.',
      action: status.siteConfigured ? undefined : 'Run /seo-connect and choose from the real list.',
      verifiable: true,
    },
    {
      number: 5,
      title: 'Run the first audit',
      state: status.hasHistory ? 'done' : 'todo',
      detail:
        'The deep audit reads 90 days against the prior 90 and establishes the baseline every later week is compared against.',
      action: status.hasHistory ? undefined : 'Run /seo-audit.',
      verifiable: true,
    },
    {
      number: 6,
      title: 'Schedule the weekly run',
      state: status.scheduled ? 'done' : 'todo',
      detail:
        'Set it once and the consultant keeps working. Weekly runs compare whole weeks, so the report never reads a partial week as a collapse.',
      action: status.scheduled ? undefined : 'Run /seo-schedule.',
      verifiable: true,
    },
  ];
}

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
export function nextStep(steps: readonly SetupStep[]): SetupStep | undefined {
  const started = steps.some((step) => step.verifiable && step.state === 'done');
  const candidates = started ? steps.filter((step) => step.state !== 'unknown') : steps;
  return candidates.find((step) => step.state !== 'done');
}

/** True once every step this process can verify has been completed. */
export function isSetupComplete(steps: readonly SetupStep[]): boolean {
  return steps.filter((step) => step.verifiable).every((step) => step.state === 'done');
}
