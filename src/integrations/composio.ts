/**
 * Composio transport.
 *
 * Composio is the authentication and integration layer: it owns the Google
 * OAuth flow, stores and refreshes tokens, and exposes provider APIs as
 * uniformly-shaped "tools". This module is the only place in the codebase that
 * speaks HTTP to it.
 *
 * Design notes
 * ------------
 * `fetch` is injected rather than imported so the whole integration surface is
 * testable without a network or a real account.
 *
 * Tool slugs are *resolved at runtime*, not hardcoded. Composio's catalog
 * evolves, and a hardcoded slug that has since been renamed fails at 8am on a
 * Monday with an opaque 404. Instead we try a list of known candidates, and if
 * none match, query the live catalog and pick the best match. Resolutions are
 * cached on disk so the discovery cost is paid once. See `resolveTool()`.
 */

import { SeoError } from '../core/errors.js';
import type { ComposioConfig, HttpConfig } from '../core/config.js';
import type { Logger } from '../core/logger.js';
import { isRecord, sleep } from '../core/util.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ComposioClientOptions {
  readonly config: ComposioConfig;
  readonly http: HttpConfig;
  readonly logger: Logger;
  readonly fetch?: FetchLike;
}

/** A tool as described by Composio's catalog. */
export interface ComposioToolDescriptor {
  readonly slug: string;
  readonly name?: string;
  readonly description?: string;
  readonly toolkit?: string;
}

export interface ComposioConnection {
  readonly id: string;
  readonly toolkit: string;
  readonly status: string;
  readonly userId?: string;
}

/** Successful tool execution payload, already unwrapped from the envelope. */
export interface ToolExecutionResult {
  readonly data: unknown;
  readonly successful: boolean;
  readonly logId?: string;
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

export class ComposioClient {
  private readonly config: ComposioConfig;
  private readonly http: HttpConfig;
  private readonly logger: Logger;
  private readonly fetchImpl: FetchLike;
  private toolkitCache = new Map<string, ComposioToolDescriptor[]>();

  constructor(options: ComposioClientOptions) {
    this.config = options.config;
    this.http = options.http;
    this.logger = options.logger;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  }

  get userId(): string {
    return this.config.userId;
  }

  private requireKey(): string {
    if (!this.config.apiKey) {
      throw new SeoError({
        code: 'NOT_CONNECTED',
        message: 'Composio is not configured.',
        cause: 'No API key is available to this process.',
        remediation:
          'Add your Composio API key in Claude Code plugin settings, or export COMPOSIO_API_KEY. Get one at https://dashboard.composio.dev.',
      });
    }
    return this.config.apiKey;
  }

  /** Low-level request with timeout, bounded retry and error normalization. */
  private async request<T>(
    path: string,
    init: RequestInit & { method: string },
    context: string,
  ): Promise<T> {
    const url = `${this.config.baseUrl}${path}`;
    const apiKey = this.requireKey();
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.http.retries; attempt += 1) {
      if (attempt > 0) {
        // Exponential backoff with jitter; Composio rate-limits per-account.
        const delay = Math.min(2 ** attempt * 400, 8_000) + Math.random() * 250;
        this.logger.debug(`retrying ${context} in ${Math.round(delay)}ms (attempt ${attempt + 1})`);
        await sleep(delay);
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.http.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          ...init,
          signal: controller.signal,
          headers: {
            'x-api-key': apiKey,
            'content-type': 'application/json',
            accept: 'application/json',
            'user-agent': 'seo-consultant/1.0 (+https://github.com/seo-consultant)',
            ...(init.headers ?? {}),
          },
        });

        if (response.ok) return (await response.json()) as T;

        const body = await response.text().catch(() => '');
        if (RETRYABLE_STATUS.has(response.status) && attempt < this.http.retries) {
          lastError = new Error(`HTTP ${response.status}`);
          continue;
        }
        throw this.mapHttpError(response.status, body, context);
      } catch (error) {
        if (error instanceof SeoError) throw error;
        const isAbort = error instanceof Error && error.name === 'AbortError';
        lastError = error;
        if (attempt >= this.http.retries) {
          throw new SeoError({
            code: isAbort ? 'NETWORK_ERROR' : 'NETWORK_ERROR',
            message: `Could not reach Composio while ${context}.`,
            cause: isAbort
              ? `The request exceeded the ${this.http.timeoutMs}ms timeout.`
              : 'The network request failed before a response was received.',
            remediation:
              'Check your internet connection and https://status.composio.dev, then retry. Increase SEO_HTTP_TIMEOUT_MS if your network is slow.',
            underlying: error,
            retryable: true,
          });
        }
      } finally {
        clearTimeout(timer);
      }
    }

    throw new SeoError({
      code: 'NETWORK_ERROR',
      message: `Composio request failed while ${context}.`,
      remediation: 'Retry in a few minutes. If it persists, check https://status.composio.dev.',
      underlying: lastError,
      retryable: true,
    });
  }

  private mapHttpError(status: number, body: string, context: string): SeoError {
    const detail = extractMessage(body);
    if (status === 401 || status === 403) {
      return new SeoError({
        code: 'AUTH_FAILED',
        message: `Composio rejected the request while ${context}.`,
        cause:
          status === 401
            ? 'The API key is missing, malformed, or has been revoked.'
            : 'The API key is valid but lacks permission for this resource.',
        remediation:
          'Verify your Composio API key in Claude Code plugin settings, or generate a new one at https://dashboard.composio.dev.',
      });
    }
    if (status === 404) {
      return new SeoError({
        code: 'NOT_FOUND',
        message: `Composio returned 404 while ${context}.`,
        cause: detail || 'The tool or resource does not exist in this account.',
        remediation:
          'Run `seo-consultant doctor --refresh-tools` to re-discover the current Composio tool catalog.',
      });
    }
    if (status === 429) {
      return new SeoError({
        code: 'RATE_LIMITED',
        message: `Composio rate limit reached while ${context}.`,
        cause: 'Too many requests were issued in a short window.',
        remediation: 'Wait a few minutes and retry. Reduce --max-pages if you are crawling.',
        retryable: true,
      });
    }
    return new SeoError({
      code: 'PROVIDER_ERROR',
      message: `Composio returned HTTP ${status} while ${context}.`,
      cause: detail || 'The provider did not explain the failure.',
      remediation:
        'Retry once. If it persists, check the connection in https://dashboard.composio.dev and re-authorize it.',
      retryable: status >= 500,
    });
  }

  /**
   * Execute a Composio tool.
   *
   * Composio wraps provider responses in `{ data, error, successful }`. A 200
   * with `successful: false` is a provider-level failure (expired Google
   * token, missing scope) and is mapped onto the same actionable error type as
   * a transport failure.
   */
  async execute(
    toolSlug: string,
    args: Record<string, unknown>,
    options: { connectedAccountId?: string } = {},
  ): Promise<ToolExecutionResult> {
    const payload: Record<string, unknown> = {
      user_id: this.config.userId,
      arguments: args,
    };
    if (options.connectedAccountId) payload.connected_account_id = options.connectedAccountId;

    const raw = await this.request<Record<string, unknown>>(
      `/tools/execute/${encodeURIComponent(toolSlug)}`,
      { method: 'POST', body: JSON.stringify(payload) },
      `executing ${toolSlug}`,
    );

    const successful = raw.successful !== false && raw.error == null;
    if (!successful) {
      throw this.mapToolError(toolSlug, raw.error);
    }
    return {
      data: raw.data ?? raw,
      successful: true,
      logId: typeof raw.log_id === 'string' ? raw.log_id : undefined,
    };
  }

  private mapToolError(toolSlug: string, error: unknown): SeoError {
    const message = typeof error === 'string' ? error : extractMessage(JSON.stringify(error ?? ''));
    const lower = message.toLowerCase();

    if (lower.includes('invalid_grant') || lower.includes('token has been expired')) {
      return new SeoError({
        code: 'AUTH_EXPIRED',
        message: `The Google connection behind ${toolSlug} has expired.`,
        cause:
          'Google invalidated the refresh token. This happens when access is revoked, the password changes, or the connection sat unused past its expiry.',
        remediation: 'Run /seo-connect and re-authorize Google.',
      });
    }
    if (lower.includes('insufficient') && lower.includes('scope')) {
      return new SeoError({
        code: 'AUTH_FAILED',
        message: `The Google connection is missing a scope required by ${toolSlug}.`,
        cause: 'The account was authorized without the Search Console or Analytics read scope.',
        remediation:
          'Run /seo-connect --reconnect and accept every requested permission on the Google consent screen.',
      });
    }
    if (lower.includes('permission') || lower.includes('forbidden')) {
      return new SeoError({
        code: 'AUTH_FAILED',
        message: `Google denied access for ${toolSlug}.`,
        cause: 'The authorized Google account does not have access to the selected property.',
        remediation:
          'Confirm the Google account you authorized has at least read access to this Search Console property / GA4 property, then run /seo-connect again.',
      });
    }
    return new SeoError({
      code: 'PROVIDER_ERROR',
      message: `${toolSlug} failed.`,
      cause: message || 'Composio reported a failure without a message.',
      remediation:
        'Retry once. If it persists, open the connection in https://dashboard.composio.dev and re-authorize it.',
      retryable: true,
    });
  }

  /** All tools in a toolkit, cached per process. */
  async listTools(toolkitSlug: string): Promise<ComposioToolDescriptor[]> {
    const cached = this.toolkitCache.get(toolkitSlug);
    if (cached) return cached;

    const raw = await this.request<Record<string, unknown>>(
      `/tools?toolkit_slug=${encodeURIComponent(toolkitSlug)}&limit=200`,
      { method: 'GET' },
      `listing tools for ${toolkitSlug}`,
    );
    const items = extractArray(raw);
    const tools = items
      .filter(isRecord)
      .map((item) => ({
        slug: String(item.slug ?? item.name ?? ''),
        name: typeof item.name === 'string' ? item.name : undefined,
        description: typeof item.description === 'string' ? item.description : undefined,
        toolkit: toolkitSlug,
      }))
      .filter((tool) => tool.slug.length > 0);

    this.toolkitCache.set(toolkitSlug, tools);
    return tools;
  }

  /** Connections owned by the configured user, optionally filtered by toolkit. */
  async listConnections(toolkitSlug?: string): Promise<ComposioConnection[]> {
    const params = new URLSearchParams({ user_ids: this.config.userId, limit: '50' });
    if (toolkitSlug) params.set('toolkit_slugs', toolkitSlug);

    const raw = await this.request<Record<string, unknown>>(
      `/connected_accounts?${params.toString()}`,
      { method: 'GET' },
      'listing connected accounts',
    );
    return extractArray(raw)
      .filter(isRecord)
      .map((item) => ({
        id: String(item.id ?? ''),
        toolkit: String(
          (isRecord(item.toolkit) ? item.toolkit.slug : undefined) ?? item.toolkit_slug ?? '',
        ).toLowerCase(),
        status: String(item.status ?? 'UNKNOWN').toUpperCase(),
        userId: typeof item.user_id === 'string' ? item.user_id : undefined,
      }))
      .filter((connection) => connection.id.length > 0);
  }

  /** True when an ACTIVE connection exists for the toolkit. */
  async isConnected(toolkitSlug: string): Promise<boolean> {
    const connections = await this.listConnections(toolkitSlug);
    return connections.some((connection) => connection.status === 'ACTIVE');
  }
}

// ---------------------------------------------------------------------------
// Response-shape helpers
//
// Composio has used `items`, `data`, and bare arrays across API versions.
// Accepting all three costs three lines and removes a whole class of breakage.
// ---------------------------------------------------------------------------

export function extractArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return [];
  for (const key of ['items', 'data', 'results', 'rows']) {
    const value = raw[key];
    if (Array.isArray(value)) return value;
    if (isRecord(value)) {
      for (const nested of ['items', 'data', 'rows']) {
        const inner = value[nested];
        if (Array.isArray(inner)) return inner;
      }
    }
  }
  return [];
}

function extractMessage(body: string): string {
  if (!body) return '';
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'string') return parsed;
    if (isRecord(parsed)) {
      for (const key of ['message', 'error', 'detail', 'error_description']) {
        const value = parsed[key];
        if (typeof value === 'string' && value) return value;
        if (isRecord(value) && typeof value.message === 'string') return value.message;
      }
    }
  } catch {
    /* fall through to raw text */
  }
  return body.slice(0, 300);
}
