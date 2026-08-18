/**
 * Terminal output.
 *
 * Two rules:
 *  - Everything human-facing goes to stderr, so stdout stays a clean channel
 *    for `--json` payloads that Claude (or a shell pipeline) can parse.
 *  - Every string passes through `redact()` before it is written, so a leaked
 *    token in an upstream error message can never reach a terminal, a log
 *    file, or a screenshot.
 */
import { redact } from './config.js';
const LEVEL_ORDER = { debug: 10, info: 20, warn: 30, error: 40 };
/** ANSI colors, disabled when not a TTY or when NO_COLOR is set. */
function supportsColor() {
    if (process.env.NO_COLOR !== undefined)
        return false;
    if (process.env.FORCE_COLOR !== undefined)
        return true;
    return process.stderr.isTTY === true;
}
const useColor = supportsColor();
const paint = (code, value) => (useColor ? `[${code}m${value}[0m` : value);
export const style = {
    bold: (v) => paint('1', v),
    dim: (v) => paint('2', v),
    red: (v) => paint('31', v),
    green: (v) => paint('32', v),
    yellow: (v) => paint('33', v),
    blue: (v) => paint('34', v),
    magenta: (v) => paint('35', v),
    cyan: (v) => paint('36', v),
};
export function createLogger(options = {}) {
    const level = options.level ?? 'info';
    const threshold = LEVEL_ORDER[level];
    const quiet = options.quiet ?? false;
    const write = (target, message) => {
        if (quiet && LEVEL_ORDER[target] < LEVEL_ORDER.warn)
            return;
        if (LEVEL_ORDER[target] < threshold)
            return;
        process.stderr.write(`${redact(message)}\n`);
    };
    return {
        debug: (message) => write('debug', style.dim(`  ${message}`)),
        info: (message) => write('info', message),
        warn: (message) => write('warn', `${style.yellow('!')} ${message}`),
        error: (message) => write('error', `${style.red('✗')} ${message}`),
        success: (message) => write('info', `${style.green('✓')} ${message}`),
        heading: (message) => write('info', `\n${style.bold(message)}`),
        skipped: (message, reason) => write('info', `${style.dim('○')} ${message} ${style.dim(`— ${reason}`)}`),
        out: (message) => process.stdout.write(`${message}\n`),
    };
}
/** A logger that discards everything. Used in tests. */
export function silentLogger() {
    const noop = () => { };
    return {
        debug: noop,
        info: noop,
        warn: noop,
        error: noop,
        success: noop,
        heading: noop,
        skipped: noop,
        out: noop,
    };
}
//# sourceMappingURL=logger.js.map