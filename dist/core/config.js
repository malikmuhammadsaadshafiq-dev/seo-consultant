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
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { SeoError } from './errors.js';
const DEFAULT_BASE_URL = 'https://backend.composio.dev/api/v3';
const DEFAULT_TIMEZONE = 'Asia/Karachi';
/**
 * Read a setting from either the plugin option or the plain environment
 * variable, preferring the plugin option (keychain-backed).
 */
function readSetting(env, name) {
    const pluginValue = env[`CLAUDE_PLUGIN_OPTION_${name.toUpperCase()}`];
    const value = pluginValue ?? env[name];
    const trimmed = value?.trim();
    return trimmed === '' ? undefined : trimmed;
}
function readInt(env, name, fallback) {
    const raw = readSetting(env, name);
    if (raw === undefined)
        return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
/**
 * Resolve the workspace root.
 *
 * Order: explicit `SEO_HOME` > Claude Code's per-plugin data directory (which
 * survives plugin updates) > `~/.seo-consultant`.
 */
export function resolveHome(env = process.env) {
    const explicit = readSetting(env, 'SEO_HOME');
    if (explicit)
        return resolve(explicit);
    const pluginData = env.CLAUDE_PLUGIN_DATA?.trim();
    if (pluginData)
        return join(resolve(pluginData), 'seo');
    return join(homedir(), '.seo-consultant');
}
/**
 * Build the exact command a recurring local job must run to reach the same
 * workspace a user configured interactively.
 *
 * `resolveHome` prefers `CLAUDE_PLUGIN_DATA`, which only Claude Code's plugin
 * runtime sets. A bare cron entry or Task Scheduler action never has that
 * variable, so without pinning `SEO_HOME` explicitly here, the scheduled run
 * silently resolves to a different, empty `~/.seo-consultant` — not a config
 * a user would think to connect back to a working interactive setup.
 */
export function scheduledRunPlan(home, siteId) {
    const command = `seo-consultant audit --weekly --site ${siteId}`;
    return {
        home,
        command,
        posixCommand: `SEO_HOME="${home}" ${command}`,
        windowsCommand: `cmd /c "set SEO_HOME=${home}&& ${command}"`,
    };
}
export function loadConfig(env = process.env) {
    const timezone = readSetting(env, 'SEO_TIMEZONE') ?? DEFAULT_TIMEZONE;
    assertValidTimezone(timezone);
    return {
        home: resolveHome(env),
        composio: {
            apiKey: readSetting(env, 'COMPOSIO_API_KEY'),
            userId: readSetting(env, 'COMPOSIO_USER_ID') ?? 'default',
            baseUrl: (readSetting(env, 'COMPOSIO_BASE_URL') ?? DEFAULT_BASE_URL).replace(/\/+$/, ''),
        },
        http: {
            timeoutMs: readInt(env, 'SEO_HTTP_TIMEOUT_MS', 45_000),
            retries: readInt(env, 'SEO_HTTP_RETRIES', 3),
        },
        debug: readSetting(env, 'SEO_DEBUG') === '1',
        timezone,
    };
}
function assertValidTimezone(timezone) {
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    }
    catch {
        throw new SeoError({
            code: 'CONFIG_INVALID',
            message: `"${timezone}" is not a valid IANA timezone.`,
            cause: 'Timezones must be IANA identifiers such as "Asia/Karachi" or "America/New_York".',
            remediation: 'Set SEO_TIMEZONE to a valid IANA timezone, or run /seo-schedule to pick one interactively.',
        });
    }
}
/**
 * Assert that headless (API-mode) collection is possible.
 *
 * Called only by commands that must run without Claude in the loop - chiefly
 * the scheduled Monday routine. Interactive commands fall back to MCP mode.
 */
export function requireApiMode(config) {
    if (!config.composio.apiKey) {
        throw new SeoError({
            code: 'NOT_CONNECTED',
            message: 'No Composio API key is configured, so data cannot be collected headlessly.',
            cause: 'Scheduled runs execute without a conversation, so they cannot use Claude‑driven MCP tool calls and need their own credential.',
            remediation: 'Add your Composio API key in Claude Code plugin settings (stored in your OS keychain), or export COMPOSIO_API_KEY for local runs. Get a key at https://dashboard.composio.dev.',
            stillWorks: [
                'Interactive analysis via /seo-audit, which uses Claude’s Composio MCP tools',
                'Re-running reports and dashboards from already-collected data',
            ],
        });
    }
    return config.composio.apiKey;
}
/** True when headless collection is possible. */
export function hasApiMode(config) {
    return typeof config.composio.apiKey === 'string' && config.composio.apiKey.length > 0;
}
/**
 * Redact anything that looks like a credential before it reaches a log,
 * a report, or an error message.
 */
export function redact(value) {
    return value
        .replace(/(sk-|pk-|comp_|ak_)[A-Za-z0-9_-]{6,}/g, '$1***REDACTED***')
        .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]{8,}/gi, '$1***REDACTED***')
        .replace(/("?(?:api[_-]?key|x-api-key|access_token|refresh_token|client_secret|password)"?\s*[:=]\s*"?)([^",\s}]+)/gi, 
    // An angle-bracketed placeholder is documentation, not a credential.
    // Redacting `<your-composio-api-key>` hid the one command a new user has
    // to copy, which made the setup survey useless at exactly the moment it
    // mattered. A real key never looks like this.
    (match, prefix, value) => /^<[^<>]*>$/.test(value) ? match : `${prefix}***REDACTED***`);
}
//# sourceMappingURL=config.js.map