/**
 * Errors that can explain themselves.
 *
 * Section 24 of the product brief: never fail silently, and always tell the
 * user what failed, why, what still works, and what to do next. That contract
 * is enforced by the type system here - you cannot construct a SeoError
 * without supplying remediation text.
 */
export type ErrorCode = 'NOT_CONNECTED' | 'AUTH_FAILED' | 'AUTH_EXPIRED' | 'PROPERTY_NOT_SELECTED' | 'PROPERTY_AMBIGUOUS' | 'INSUFFICIENT_DATA' | 'PROVIDER_ERROR' | 'RATE_LIMITED' | 'NETWORK_ERROR' | 'CRAWL_FAILED' | 'SITE_UNREACHABLE' | 'CAPABILITY_UNAVAILABLE' | 'CONFIG_INVALID' | 'STATE_CORRUPT' | 'NOT_FOUND' | 'USAGE';
export interface SeoErrorOptions {
    /** What failed, in one sentence, in the user's vocabulary. */
    readonly message: string;
    readonly code: ErrorCode;
    /** Why it most likely happened. */
    readonly cause?: string;
    /** What the user should do about it. Required - this is the whole point. */
    readonly remediation: string;
    /** Capabilities or analyses that still work despite this failure. */
    readonly stillWorks?: readonly string[];
    /** Underlying error, kept for `--debug` output only. */
    readonly underlying?: unknown;
    /** True when a retry has a realistic chance of succeeding. */
    readonly retryable?: boolean;
}
export declare class SeoError extends Error {
    readonly code: ErrorCode;
    /** Overrides the built-in `Error.cause` with a human-readable explanation. */
    readonly cause?: string;
    readonly remediation: string;
    readonly stillWorks: readonly string[];
    readonly underlying?: unknown;
    readonly retryable: boolean;
    constructor(options: SeoErrorOptions);
    /** Multi-line, terminal-friendly rendering of the full error contract. */
    format(): string;
    toJSON(): Record<string, unknown>;
}
/** Narrow an unknown thrown value into something printable. */
export declare function toError(value: unknown): Error;
export declare function isSeoError(value: unknown): value is SeoError;
export declare const errors: {
    readonly notConnected: (provider: string) => SeoError;
    readonly authExpired: (provider: string) => SeoError;
    readonly propertyNotSelected: (kind: "Search Console" | "GA4") => SeoError;
    readonly insufficientData: (detail: string, remediation: string) => SeoError;
    readonly capabilityUnavailable: (capability: string, remediation: string) => SeoError;
    readonly usage: (message: string, remediation: string) => SeoError;
    readonly notFound: (what: string, remediation: string) => SeoError;
};
//# sourceMappingURL=errors.d.ts.map