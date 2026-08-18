/**
 * Runtime configuration and secret resolution.
 *
 * Secrets are read from the environment and never written to disk, never
 * logged, and never included in any generated artifact. When this runs as a
 * Claude Code plugin, Claude Code stores the API key in the OS keychain
 * (declared `sensitive` in plugin.json) and exposes it to the process as
 * `CLAUDE_PLUGIN_OPTION_COMPOSIO_API_KEY`. Local development can use a
 * gitignored `.env` via the shell instead. Both paths converge here.
 */
export interface RuntimeConfig {
    /** Root directory for workspace config, historical state, and artifacts. */
    readonly home: string;
    readonly composio: ComposioConfig;
    readonly http: HttpConfig;
    readonly debug: boolean;
    /** IANA timezone for scheduling and week boundaries. */
    readonly timezone: string;
}
export interface ComposioConfig {
    /** Undefined in MCP mode, where Claude executes the tool calls instead. */
    readonly apiKey?: string;
    readonly userId: string;
    readonly baseUrl: string;
}
export interface HttpConfig {
    readonly timeoutMs: number;
    readonly retries: number;
}
type Env = Record<string, string | undefined>;
/**
 * Resolve the workspace root.
 *
 * Order: explicit `SEO_HOME` > Claude Code's per-plugin data directory (which
 * survives plugin updates) > `~/.seo-consultant`.
 */
export declare function resolveHome(env?: Env): string;
export declare function loadConfig(env?: Env): RuntimeConfig;
/**
 * Assert that headless (API-mode) collection is possible.
 *
 * Called only by commands that must run without Claude in the loop - chiefly
 * the scheduled Monday routine. Interactive commands fall back to MCP mode.
 */
export declare function requireApiMode(config: RuntimeConfig): string;
/** True when headless collection is possible. */
export declare function hasApiMode(config: RuntimeConfig): boolean;
/**
 * Redact anything that looks like a credential before it reaches a log,
 * a report, or an error message.
 */
export declare function redact(value: string): string;
export {};
//# sourceMappingURL=config.d.ts.map