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
import type { AppContext } from '../app.js';
import { type Logger } from '../core/logger.js';
import { type ParsedArgs } from './args.js';
export interface CommandContext {
    readonly app: AppContext;
    readonly args: ParsedArgs;
    readonly logger: Logger;
    readonly json: boolean;
}
type CommandResult = Record<string, unknown> | void;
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
export declare function commandSetup(context: CommandContext): Promise<CommandResult>;
export declare function commandConnect(context: CommandContext): Promise<CommandResult>;
export declare function commandStatus(context: CommandContext): Promise<CommandResult>;
export declare function commandAudit(context: CommandContext): Promise<CommandResult>;
/** Rebuild the report and dashboard from stored state, with no provider calls. */
export declare function commandRender(context: CommandContext, target: 'report' | 'dashboard'): Promise<CommandResult>;
export declare function commandCalendar(context: CommandContext): Promise<CommandResult>;
type InspectKind = 'opportunities' | 'technical' | 'links' | 'clusters' | 'backlinks';
export declare function commandInspect(context: CommandContext, kind: InspectKind): Promise<CommandResult>;
/**
 * Fold raw MCP tool output into a full run.
 *
 * This is the no-API-key path: Claude calls the Composio MCP tools in
 * conversation, saves each raw response, and this command normalizes and
 * analyzes them through the identical pipeline API mode uses.
 */
export declare function commandIngest(context: CommandContext): Promise<CommandResult>;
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
export declare function commandSchedule(context: CommandContext): Promise<CommandResult>;
/** Diagnose setup problems and re-discover Composio tool slugs. */
export declare function commandDoctor(context: CommandContext): Promise<CommandResult>;
export {};
//# sourceMappingURL=commands.d.ts.map