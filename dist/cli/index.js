#!/usr/bin/env node
/**
 * CLI entry point.
 *
 * Exit codes are meaningful, because a scheduled Monday run needs to be able
 * to signal failure to whatever invoked it:
 *   0  success
 *   1  a handled SeoError (the message always includes what to do next)
 *   2  usage error
 *   70 an unexpected internal failure
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger, style } from '../core/logger.js';
import { isSeoError, toError } from '../core/errors.js';
import { createApp } from '../app.js';
import { flagBool, parseArgs } from './args.js';
import { commandAudit, commandCalendar, commandConnect, commandDoctor, commandIngest, commandInspect, commandRender, commandSchedule, commandSetup, commandStatus, } from './commands.js';
/**
 * Read the version from package.json rather than duplicating it here.
 *
 * A hardcoded copy drifts silently: 1.0.1 shipped with the CLI still
 * reporting 1.0.0, which sends a bug report at the wrong revision. Resolved
 * from this module's own location so it works from dist/ and from a plugin
 * install alike.
 */
const VERSION = (() => {
    try {
        const here = dirname(fileURLToPath(import.meta.url));
        const raw = readFileSync(join(here, '..', '..', 'package.json'), 'utf8');
        const version = JSON.parse(raw).version;
        return typeof version === 'string' ? version : 'unknown';
    }
    catch {
        // Never let a missing or unreadable manifest stop the CLI from running.
        return 'unknown';
    }
})();
const HELP = `
${style.bold('seo-consultant')} — an autonomous SEO consultant for Claude Code

${style.bold('USAGE')}
  seo-consultant <command> [options]

${style.bold('SETUP')}
  setup                             Show the setup survey and what to do next
  connect --list                    List Search Console and GA4 properties
  connect --gsc <property> [--ga4 <id>] [--site-url <url>]
                                    Configure a site
  status                            Show connection, capabilities and history
  doctor [--refresh-tools]          Diagnose setup; re-discover Composio tools

${style.bold('ANALYSIS')}
  audit                             Deep initial audit (90 days vs prior 90)
  audit --weekly                    Weekly run (last complete week vs prior)
  audit --days 28                   Custom trailing window
  audit --start <date> --end <date> Explicit date range
  ingest --gsc-queries <file> …     Analyze raw MCP tool output (no API key)

${style.bold('OUTPUT')}
  report [--stdout] [--detailed]    Regenerate the markdown report
  dashboard [--out <path>]          Regenerate the HTML dashboard
  opportunities                     List ranked opportunities
  technical                         List technical issues
  links                             List internal link opportunities
  clusters                          Show topic clusters
  backlinks                         Show backlink analysis
  calendar                          Show the content calendar
  calendar status <id> <STATUS>     Update an entry's status

${style.bold('AUTOMATION')}
  schedule [--weekday 1] [--time 08:00] [--timezone Asia/Karachi]
                                    Record the weekly cadence

${style.bold('GLOBAL OPTIONS')}
  --site <id>       Target a specific site in a multi-site workspace
  --json            Emit machine-readable JSON on stdout
  --quiet           Suppress informational output
  --debug           Verbose logging (credentials are always redacted)
  --out <path>      Write output to a specific file or directory
  --help, --version

${style.bold('EXAMPLES')}
  seo-consultant connect --gsc sc-domain:example.com --ga4 493827163
  seo-consultant audit
  seo-consultant audit --weekly --json
  seo-consultant calendar status a1b2c3d4 PUBLISHED
  seo-consultant schedule --weekday 1 --time 08:00 --timezone Asia/Karachi
`.trim();
async function dispatch(args, logger) {
    const app = createApp(logger);
    const context = { app, args, logger, json: flagBool(args, 'json') };
    switch (args.command) {
        case 'setup':
            return commandSetup(context);
        case 'connect':
            return commandConnect(context);
        case 'status':
            return commandStatus(context);
        case 'audit':
        case 'run':
            return commandAudit(context);
        case 'weekly':
            return commandAudit({
                ...context,
                args: { ...args, flags: { ...args.flags, weekly: true } },
            });
        case 'report':
            return commandRender(context, 'report');
        case 'dashboard':
            return commandRender(context, 'dashboard');
        case 'opportunities':
            return commandInspect(context, 'opportunities');
        case 'technical':
            return commandInspect(context, 'technical');
        case 'links':
            return commandInspect(context, 'links');
        case 'clusters':
            return commandInspect(context, 'clusters');
        case 'backlinks':
            return commandInspect(context, 'backlinks');
        case 'calendar':
            return commandCalendar(context);
        case 'ingest':
            return commandIngest(context);
        case 'schedule':
            return commandSchedule(context);
        case 'doctor':
            return commandDoctor(context);
        default:
            return undefined;
    }
}
export async function main(argv) {
    const args = parseArgs(argv);
    const json = flagBool(args, 'json');
    const logger = createLogger({
        level: flagBool(args, 'debug') ? 'debug' : 'info',
        // In JSON mode stdout must carry only the payload, so all prose is
        // suppressed rather than interleaved.
        quiet: flagBool(args, 'quiet') || json,
    });
    if (flagBool(args, 'version')) {
        process.stdout.write(`${VERSION}\n`);
        return 0;
    }
    if (args.command === 'help' || flagBool(args, 'help')) {
        process.stdout.write(`${HELP}\n`);
        return 0;
    }
    try {
        const result = await dispatch(args, logger);
        if (result === undefined && !isKnownCommand(args.command)) {
            process.stderr.write(`${style.red('✗')} Unknown command "${args.command}".\n\n  Run ${style.bold('seo-consultant --help')} to see available commands.\n`);
            return 2;
        }
        if (json && result !== undefined) {
            process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
        return 0;
    }
    catch (error) {
        if (isSeoError(error)) {
            if (json) {
                process.stdout.write(`${JSON.stringify({ ok: false, ...error.toJSON() }, null, 2)}\n`);
            }
            else {
                process.stderr.write(`\n${error.format()}\n`);
            }
            if (flagBool(args, 'debug') && error.underlying) {
                process.stderr.write(`\n${style.dim(String(error.underlying))}\n`);
            }
            return error.code === 'USAGE' ? 2 : 1;
        }
        const normalized = toError(error);
        process.stderr.write(`\n${style.red('✗')} Unexpected error: ${normalized.message}\n\n  This is a bug. Please report it at https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/issues\n`);
        if (flagBool(args, 'debug') && normalized.stack) {
            process.stderr.write(`\n${style.dim(normalized.stack)}\n`);
        }
        return 70;
    }
}
const KNOWN_COMMANDS = new Set([
    'setup',
    'connect',
    'status',
    'audit',
    'run',
    'weekly',
    'report',
    'dashboard',
    'opportunities',
    'technical',
    'links',
    'clusters',
    'backlinks',
    'calendar',
    'ingest',
    'schedule',
    'doctor',
    'help',
]);
function isKnownCommand(command) {
    return KNOWN_COMMANDS.has(command);
}
// Only self-execute when invoked as a binary, so tests can import `main`.
const isDirectInvocation = process.argv[1] !== undefined &&
    (process.argv[1].endsWith('index.js') || process.argv[1].includes('seo-consultant'));
if (isDirectInvocation) {
    main(process.argv.slice(2))
        .then((code) => {
        process.exitCode = code;
    })
        .catch((error) => {
        process.stderr.write(`Fatal: ${toError(error).message}\n`);
        process.exitCode = 70;
    });
}
//# sourceMappingURL=index.js.map