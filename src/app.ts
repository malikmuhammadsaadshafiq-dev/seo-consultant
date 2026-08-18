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

import { hasApiMode, loadConfig, type RuntimeConfig } from './core/config.js';
import type { Logger } from './core/logger.js';
import { StateStore } from './state/store.js';
import { ComposioClient } from './integrations/composio.js';
import { ToolResolver, type Operation } from './integrations/tool-registry.js';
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

export function createApp(logger: Logger, env: NodeJS.ProcessEnv = process.env): AppContext {
  const config = loadConfig(env);
  const store = new StateStore(config.home);

  let composioClient: ComposioClient | undefined;
  let toolResolver: ToolResolver | undefined;
  let resolverDirty = false;

  const composio = async (): Promise<ComposioClient> => {
    if (!composioClient) {
      composioClient = new ComposioClient({
        config: config.composio,
        http: config.http,
        logger,
      });
    }
    return composioClient;
  };

  const resolver = async (): Promise<ToolResolver> => {
    if (!toolResolver) {
      const client = await composio();
      const cache = await store.loadToolCache();
      toolResolver = new ToolResolver({
        client,
        logger,
        cache,
        onResolve: (operation: Operation, slug: string) => {
          resolverDirty = true;
          logger.debug(`resolved ${operation} -> ${slug}`);
        },
      });
    }
    return toolResolver;
  };

  return {
    config,
    store,
    logger,
    apiMode: hasApiMode(config),
    composio,
    resolver,

    async searchConsole() {
      return new SearchConsoleProvider({ client: await composio(), resolver: await resolver() });
    },

    async analytics() {
      return new AnalyticsProvider({ client: await composio(), resolver: await resolver() });
    },

    async backlinks(provider) {
      return new BacklinkProvider({
        client: await composio(),
        resolver: await resolver(),
        provider,
      });
    },

    performance() {
      return new PerformanceProvider({
        apiKey: env.PAGESPEED_API_KEY ?? env.CLAUDE_PLUGIN_OPTION_PAGESPEED_API_KEY,
        logger,
      });
    },

    async flush() {
      if (toolResolver && resolverDirty) {
        await store.saveToolCache(toolResolver.snapshot());
        resolverDirty = false;
      }
    },
  };
}
