import { describe, expect, it } from 'vitest';
import {
  COMPOSIO_MCP_URL,
  composioConnectCommand,
  isSetupComplete,
  nextStep,
  setupSteps,
  type SetupStatus,
} from '../../src/core/onboarding.js';

const FRESH: SetupStatus = {
  apiMode: false,
  siteConfigured: false,
  hasHistory: false,
  scheduled: false,
};

describe('setup survey', () => {
  it('gives a brand new user every step, not just the next one', () => {
    const steps = setupSteps(FRESH);
    expect(steps.map((step) => step.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('tells the user how to connect Composio instead of only that they must', () => {
    // The bug this guards: every surface used to say "connect Composio and
    // stop", naming the task without saying how to do it.
    const connectStep = setupSteps(FRESH).find((step) => step.number === 2);
    expect(connectStep?.action).toContain('claude mcp add');
    expect(connectStep?.action).toContain(COMPOSIO_MCP_URL);
  });

  it('never claims a connector it cannot observe', () => {
    // The CLI cannot read Claude Code's MCP servers. Reporting "done" would be
    // a guess, and reporting "todo" would nag a user who is already connected.
    const steps = setupSteps(FRESH);
    for (const step of steps.filter((candidate) => !candidate.verifiable)) {
      expect(step.state).toBe('unknown');
    }
  });

  it('treats an API key as proof the user reached Composio', () => {
    const steps = setupSteps({ ...FRESH, apiMode: true });
    const composio = steps.filter((step) => !step.verifiable);
    expect(composio.every((step) => step.state === 'done')).toBe(true);
    expect(composio.every((step) => step.action === undefined)).toBe(true);
  });

  it('marks observable progress as it happens', () => {
    const steps = setupSteps({ ...FRESH, siteConfigured: true });
    expect(steps.find((step) => step.number === 4)?.state).toBe('done');
    expect(steps.find((step) => step.number === 5)?.state).toBe('todo');
  });

  it('points at the first incomplete step', () => {
    expect(nextStep(setupSteps(FRESH))?.number).toBe(1);
    expect(nextStep(setupSteps({ ...FRESH, apiMode: true }))?.number).toBe(4);
  });

  it('stops sending a connected user back to step 1', () => {
    // MCP-mode users have no API key, so steps 1-3 stay unknown forever. Once
    // they have configured a property they have demonstrably been through
    // Composio, and "next: create a Composio account" is noise.
    const steps = setupSteps({ ...FRESH, siteConfigured: true });
    expect(nextStep(steps)?.number).toBe(5);
    // Still displayed honestly as unobserved, not silently marked done.
    expect(steps.find((step) => step.number === 1)?.state).toBe('unknown');
  });

  it('is complete only when every verifiable step is done', () => {
    expect(isSetupComplete(setupSteps(FRESH))).toBe(false);
    expect(
      isSetupComplete(
        setupSteps({ apiMode: false, siteConfigured: true, hasHistory: true, scheduled: true }),
      ),
      // Unverifiable steps must not block completion, or a user running in MCP
      // mode with no API key could never be considered set up.
    ).toBe(true);
  });

  it('embeds a real key in the connect command when one is known', () => {
    expect(composioConnectCommand('ak_test')).toContain('X-API-Key:ak_test');
  });

  it('uses a placeholder rather than an empty header when no key is known', () => {
    expect(composioConnectCommand()).toContain('<your-composio-api-key>');
  });
});
