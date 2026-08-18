/**
 * Application wiring.
 *
 * Builds the object graph once — config, state store, Composio client, tool
 * resolver, provider adapters — so command implementations stay thin and
 * every command shares the same cached tool resolutions and state handles.
 *
 * Providers are created lazily. A command that only regenerates a dashboard
 * from stored state should never construct an HTTP client or require an API
 * key, and this is where that guarantee lives.
 */
import { type RuntimeConfig } from './core/config.js';
import type { Logger } from './core/logger.js';
import { StateStore } from './state/store.js';
import { ComposioClient } from './integrations/composio.js';
import { ToolResolver } from './integrations/tool-registry.js';
import { SearchConsoleProvider } from './integrations/search-console.js';
import { AnalyticsProvider } from './integrations/analytics.js';
import { BacklinkProvider, type BacklinkProviderName } from './integrations/backlinks.js';
import { PerformanceProvider } from './integrations/performance.js';
export interface AppContext {
    readonly config: RuntimeConfig;
    readonly store: StateStore;
    readonly logger: Logger;
    /** True when headless collection is possible (an API key is configured). */
    readonly apiMode: boolean;
    composio(): Promise<ComposioClient>;
    resolver(): Promise<ToolResolver>;
    searchConsole(): Promise<SearchConsoleProvider>;
    analytics(): Promise<AnalyticsProvider>;
    backlinks(provider: BacklinkProviderName): Promise<BacklinkProvider>;
    performance(): PerformanceProvider;
    /** Persist any tool resolutions learned during this process. */
    flush(): Promise<void>;
}
export declare function createApp(logger: Logger, env?: NodeJS.ProcessEnv): AppContext;
//# sourceMappingURL=app.d.ts.map