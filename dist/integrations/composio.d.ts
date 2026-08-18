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
import type { ComposioConfig, HttpConfig } from '../core/config.js';
import type { Logger } from '../core/logger.js';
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
export declare class ComposioClient {
    private readonly config;
    private readonly http;
    private readonly logger;
    private readonly fetchImpl;
    private toolkitCache;
    constructor(options: ComposioClientOptions);
    get userId(): string;
    private requireKey;
    /** Low-level request with timeout, bounded retry and error normalization. */
    private request;
    private mapHttpError;
    /**
     * Execute a Composio tool.
     *
     * Composio wraps provider responses in `{ data, error, successful }`. A 200
     * with `successful: false` is a provider-level failure (expired Google
     * token, missing scope) and is mapped onto the same actionable error type as
     * a transport failure.
     */
    execute(toolSlug: string, args: Record<string, unknown>, options?: {
        connectedAccountId?: string;
    }): Promise<ToolExecutionResult>;
    private mapToolError;
    /** All tools in a toolkit, cached per process. */
    listTools(toolkitSlug: string): Promise<ComposioToolDescriptor[]>;
    /** Connections owned by the configured user, optionally filtered by toolkit. */
    listConnections(toolkitSlug?: string): Promise<ComposioConnection[]>;
    /** True when an ACTIVE connection exists for the toolkit. */
    isConnected(toolkitSlug: string): Promise<boolean>;
}
export declare function extractArray(raw: unknown): unknown[];
//# sourceMappingURL=composio.d.ts.map