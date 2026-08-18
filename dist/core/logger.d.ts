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
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export declare const style: {
    readonly bold: (v: string) => string;
    readonly dim: (v: string) => string;
    readonly red: (v: string) => string;
    readonly green: (v: string) => string;
    readonly yellow: (v: string) => string;
    readonly blue: (v: string) => string;
    readonly magenta: (v: string) => string;
    readonly cyan: (v: string) => string;
};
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
export declare function createLogger(options?: {
    level?: LogLevel;
    quiet?: boolean;
}): Logger;
/** A logger that discards everything. Used in tests. */
export declare function silentLogger(): Logger;
//# sourceMappingURL=logger.d.ts.map