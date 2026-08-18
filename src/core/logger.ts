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

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

/** ANSI colors, disabled when not a TTY or when NO_COLOR is set. */
function supportsColor(): boolean {
  if (process.env.NO_COLOR !== undefined) return false;
  if (process.env.FORCE_COLOR !== undefined) return true;
  return process.stderr.isTTY === true;
}

const useColor = supportsColor();
const paint = (code: string, value: string): string => (useColor ? `[${code}m${value}[0m` : value);

export const style = {
  bold: (v: string) => paint('1', v),
  dim: (v: string) => paint('2', v),
  red: (v: string) => paint('31', v),
  green: (v: string) => paint('32', v),
  yellow: (v: string) => paint('33', v),
  blue: (v: string) => paint('34', v),
  magenta: (v: string) => paint('35', v),
  cyan: (v: string) => paint('36', v),
} as const;

export interface Logger {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  /** A completed step. */
  success(message: string): void;
  /** A section header. */
  heading(message: string): void;
  /** A step that could not run, with the reason and what still works. */
  skipped(message: string, reason: string): void;
  /** Raw stdout write - used only for `--json` payloads. */
  out(message: string): void;
}

export function createLogger(options: { level?: LogLevel; quiet?: boolean } = {}): Logger {
  const level = options.level ?? 'info';
  const threshold = LEVEL_ORDER[level];
  const quiet = options.quiet ?? false;

  const write = (target: LogLevel, message: string): void => {
    if (quiet && LEVEL_ORDER[target] < LEVEL_ORDER.warn) return;
    if (LEVEL_ORDER[target] < threshold) return;
    process.stderr.write(`${redact(message)}\n`);
  };

  return {
    debug: (message) => write('debug', style.dim(`  ${message}`)),
    info: (message) => write('info', message),
    warn: (message) => write('warn', `${style.yellow('!')} ${message}`),
    error: (message) => write('error', `${style.red('✗')} ${message}`),
    success: (message) => write('info', `${style.green('✓')} ${message}`),
    heading: (message) => write('info', `\n${style.bold(message)}`),
    skipped: (message, reason) =>
      write('info', `${style.dim('○')} ${message} ${style.dim(`— ${reason}`)}`),
    out: (message) => process.stdout.write(`${message}\n`),
  };
}

/** A logger that discards everything. Used in tests. */
export function silentLogger(): Logger {
  const noop = (): void => {};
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
