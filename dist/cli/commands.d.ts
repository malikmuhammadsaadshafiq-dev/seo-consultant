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
 * Record the weekly cadence.
 *
 * This stores the intent and prints the exact command the scheduler should
 * run. Creating the actual routine is left to Claude Code's own scheduling,
 * which is the right place for it — building a second scheduler daemon here
 * would duplicate infrastructure the host already provides and manages.
 */
export declare function commandSchedule(context: CommandContext): Promise<CommandResult>;
/** Diagnose setup problems and re-discover Composio tool slugs. */
export declare function commandDoctor(context: CommandContext): Promise<CommandResult>;
export {};
//# sourceMappingURL=commands.d.ts.map