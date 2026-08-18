/**
 * Errors that can explain themselves.
 *
 * Section 24 of the product brief: never fail silently, and always tell the
 * user what failed, why, what still works, and what to do next. That contract
 * is enforced by the type system here - you cannot construct a SeoError
 * without supplying remediation text.
 */

export type ErrorCode =
  | 'NOT_CONNECTED'
  | 'AUTH_FAILED'
  | 'AUTH_EXPIRED'
  | 'PROPERTY_NOT_SELECTED'
  | 'PROPERTY_AMBIGUOUS'
  | 'INSUFFICIENT_DATA'
  | 'PROVIDER_ERROR'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'CRAWL_FAILED'
  | 'SITE_UNREACHABLE'
  | 'CAPABILITY_UNAVAILABLE'
  | 'CONFIG_INVALID'
  | 'STATE_CORRUPT'
  | 'NOT_FOUND'
  | 'USAGE';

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

export class SeoError extends Error {
  readonly code: ErrorCode;
  /** Overrides the built-in `Error.cause` with a human-readable explanation. */
  override readonly cause?: string;
  readonly remediation: string;
  readonly stillWorks: readonly string[];
  readonly underlying?: unknown;
  readonly retryable: boolean;

  constructor(options: SeoErrorOptions) {
    super(options.message);
    this.name = 'SeoError';
    this.code = options.code;
    this.cause = options.cause;
    this.remediation = options.remediation;
    this.stillWorks = options.stillWorks ?? [];
    this.underlying = options.underlying;
    this.retryable = options.retryable ?? false;
  }

  /** Multi-line, terminal-friendly rendering of the full error contract. */
  format(): string {
    const lines: string[] = [`✗ ${this.message}`];
    if (this.cause) lines.push('', `  Why: ${this.cause}`);
    lines.push('', `  Fix: ${this.remediation}`);
    if (this.stillWorks.length > 0) {
      lines.push('', '  Still available:');
      for (const item of this.stillWorks) lines.push(`    • ${item}`);
    }
    return lines.join('\n');
  }

  toJSON(): Record<string, unknown> {
    return {
      error: this.code,
      message: this.message,
      cause: this.cause,
      remediation: this.remediation,
      stillWorks: this.stillWorks,
      retryable: this.retryable,
    };
  }
}

/** Narrow an unknown thrown value into something printable. */
export function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' ? value : JSON.stringify(value));
}

export function isSeoError(value: unknown): value is SeoError {
  return value instanceof SeoError;
}

// ---------------------------------------------------------------------------
// Pre-built errors for the failure modes named in the brief
// ---------------------------------------------------------------------------

export const errors = {
  notConnected(provider: string): SeoError {
    return new SeoError({
      code: 'NOT_CONNECTED',
      message: `${provider} is not connected.`,
      cause: 'No authorized Composio connection was found for this account.',
      remediation: `Run /seo-connect and authorize ${provider}.`,
    });
  },

  authExpired(provider: string): SeoError {
    return new SeoError({
      code: 'AUTH_EXPIRED',
      message: `The ${provider} connection has expired or was revoked.`,
      cause:
        'Google refresh tokens stop working when access is revoked, the password changes, or the app is removed from the account.',
      remediation: `Run /seo-connect --reconnect ${provider} to re-authorize.`,
      retryable: false,
    });
  },

  propertyNotSelected(kind: 'Search Console' | 'GA4'): SeoError {
    return new SeoError({
      code: 'PROPERTY_NOT_SELECTED',
      message: `No ${kind} property has been selected for this site.`,
      cause: 'The connection works, but the plugin does not know which property to read.',
      remediation: `Run /seo-connect to pick a ${kind} property.`,
    });
  },

  insufficientData(detail: string, remediation: string): SeoError {
    return new SeoError({
      code: 'INSUFFICIENT_DATA',
      message: `Not enough data to run this analysis: ${detail}`,
      cause:
        'Search Console needs a few days to populate, and comparisons need at least two collected periods.',
      remediation,
    });
  },

  capabilityUnavailable(capability: string, remediation: string): SeoError {
    return new SeoError({
      code: 'CAPABILITY_UNAVAILABLE',
      message: `${capability} is not available.`,
      cause: 'No provider for this capability is connected.',
      remediation,
    });
  },

  usage(message: string, remediation: string): SeoError {
    return new SeoError({ code: 'USAGE', message, remediation });
  },

  notFound(what: string, remediation: string): SeoError {
    return new SeoError({ code: 'NOT_FOUND', message: `${what} was not found.`, remediation });
  },
} as const;
