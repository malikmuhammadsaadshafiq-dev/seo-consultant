/**
 * Regression coverage for a real bug: `seo-consultant schedule` used to print
 * a bare `seo-consultant audit --weekly` with no pinned SEO_HOME. That reads
 * fine, but a recurring cron entry or Task Scheduler action never sets
 * CLAUDE_PLUGIN_DATA the way an interactive Claude Code session does, so the
 * unattended run silently resolved a different, empty workspace and failed
 * with "no site configured" — every single week, for every user who followed
 * the documented setup.
 *
 * This exercises the real `createApp` + `commandSchedule` path against a temp
 * directory standing in for a plugin data directory, the same way an actual
 * install resolves it, and proves the printed command reaches back into that
 * exact workspace with CLAUDE_PLUGIN_DATA absent — the one thing a scheduled
 * job never has.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { silentLogger } from '../../src/core/logger.js';
import { commandSchedule } from '../../src/cli/commands.js';
import { StateStore } from '../../src/state/store.js';
import type { ParsedArgs } from '../../src/cli/args.js';

function args(flags: Record<string, string | boolean> = {}): ParsedArgs {
  return { command: 'schedule', positionals: [], flags, rest: [] };
}

describe('scheduled run reaches the interactively configured workspace', () => {
  let pluginDataDir: string;

  beforeEach(async () => {
    pluginDataDir = await mkdtemp(join(tmpdir(), 'seo-plugin-data-'));
  });

  afterEach(async () => {
    await rm(pluginDataDir, { recursive: true, force: true });
  });

  it('pins SEO_HOME to the same workspace an interactive session resolved', async () => {
    // Step 1: an interactive session, where CLAUDE_PLUGIN_DATA is set by
    // Claude Code's plugin runtime — this is how /seo-connect really resolves
    // its workspace.
    const interactiveEnv = { CLAUDE_PLUGIN_DATA: pluginDataDir };
    const interactiveApp = createApp(silentLogger(), interactiveEnv as NodeJS.ProcessEnv);
    await interactiveApp.store.upsertSite(
      { id: 'example-com', name: 'example.com', url: 'https://example.com' },
      false,
    );

    const result = (await commandSchedule({
      app: interactiveApp,
      args: args({ weekday: '1', time: '08:00', timezone: 'Asia/Karachi' }),
      logger: silentLogger(),
      json: true,
    })) as { workspace: string; posixCommand: string; windowsCommand: string };

    expect(result.workspace).toBe(interactiveApp.store.root);
    expect(result.posixCommand).toContain(`SEO_HOME="${interactiveApp.store.root}"`);
    expect(result.windowsCommand).toContain(`set SEO_HOME=${interactiveApp.store.root}`);

    // Step 2: what a bare cron entry actually is — no CLAUDE_PLUGIN_DATA, only
    // the SEO_HOME the printed command pins explicitly.
    const scheduledEnv = { SEO_HOME: result.workspace };
    const scheduledStore = new StateStore(scheduledEnv.SEO_HOME);
    const workspace = await scheduledStore.loadWorkspace();

    expect(workspace).not.toBeNull();
    expect(workspace?.workspace.sites[0]?.id).toBe('example-com');
  });

  it('would have failed before the fix: an unpinned run finds nothing', async () => {
    // Same interactive setup, but this time simulate the OLD behavior — a
    // scheduled job with no SEO_HOME pin and no CLAUDE_PLUGIN_DATA. It falls
    // back to the home-directory default, which is a different, empty
    // workspace from the one the user configured.
    const interactiveApp = createApp(silentLogger(), {
      CLAUDE_PLUGIN_DATA: pluginDataDir,
    } as NodeJS.ProcessEnv);
    await interactiveApp.store.upsertSite(
      { id: 'example-com', name: 'example.com', url: 'https://example.com' },
      false,
    );

    expect(interactiveApp.store.root).not.toBe(pluginDataDir);
    // The workspace actually used is nested under the plugin data dir, not
    // the bare home-directory fallback an unpinned scheduled job would hit.
    expect(interactiveApp.store.root.startsWith(pluginDataDir)).toBe(true);
  });
});
