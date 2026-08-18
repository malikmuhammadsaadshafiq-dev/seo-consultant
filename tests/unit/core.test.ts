import { describe, expect, it } from 'vitest';
import {
  classifyPageRole,
  isSameOrigin,
  matchesPattern,
  pageLabel,
  siteUrlToOrigin,
  stripTrackingParams,
  toDomain,
  toOrigin,
  toPath,
} from '../../src/core/urls.js';
import {
  daysBetween,
  explicitWindow,
  formatRangeLabel,
  initialAuditWindow,
  isoWeekday,
  lastCompleteWeek,
  latestAvailableDate,
  nextWeekday,
  parseDate,
  startOfIsoWeek,
  trailingWindow,
} from '../../src/core/dates.js';
import {
  logNormalize,
  percentChange,
  ratio,
  stableId,
  tokenize,
  tokenSimilarity,
  truncate,
  weightedMean,
} from '../../src/core/util.js';
import { redact, scheduledRunPlan } from '../../src/core/config.js';
import { SeoError } from '../../src/core/errors.js';

describe('URL canonicalization', () => {
  // This is the join key between Search Console and GA4. If it drifts, the
  // cross-analysis silently produces zero matches while looking plausible.
  it('reduces any URL form to the same canonical path', () => {
    const variants = [
      'https://example.com/blog/post',
      'https://example.com/blog/post/',
      'https://example.com/blog/post?utm_source=newsletter',
      'https://example.com/blog/post#section',
      'http://www.example.com/blog/post/',
      '/blog/post',
      '/blog/post/',
      'blog/post',
    ];
    for (const variant of variants) {
      expect(toPath(variant), variant).toBe('/blog/post');
    }
  });

  it('collapses duplicate slashes and normalizes the root', () => {
    expect(toPath('https://example.com//blog///post//')).toBe('/blog/post');
    expect(toPath('https://example.com')).toBe('/');
    expect(toPath('https://example.com/')).toBe('/');
    expect(toPath('')).toBe('/');
  });

  it('preserves path case, because URLs are case-sensitive after the host', () => {
    expect(toPath('https://example.com/Blog/Post')).toBe('/Blog/Post');
  });

  it('decodes percent-encoded paths so they match GA4 reporting', () => {
    expect(toPath('https://example.com/caf%C3%A9')).toBe('/café');
  });

  it('normalizes origins and domains', () => {
    expect(toOrigin('https://Example.com/')).toBe('https://example.com');
    expect(toDomain('https://www.Example.com/path')).toBe('example.com');
    expect(isSameOrigin('https://www.example.com/a', 'https://example.com/b')).toBe(true);
    expect(isSameOrigin('https://example.com', 'https://other.com')).toBe(false);
  });

  it('converts Search Console property identifiers to origins', () => {
    expect(siteUrlToOrigin('sc-domain:example.com')).toBe('https://example.com');
    expect(siteUrlToOrigin('https://example.com/')).toBe('https://example.com');
  });

  it('strips tracking parameters but keeps meaningful ones', () => {
    expect(stripTrackingParams('https://example.com/a?utm_source=x&page=2')).toBe(
      'https://example.com/a?page=2',
    );
  });

  it('classifies page roles, with explicit patterns winning over heuristics', () => {
    expect(classifyPageRole('/products/shoes')).toBe('commercial');
    expect(classifyPageRole('/blog/guide')).toBe('informational');
    expect(classifyPageRole('/about')).toBe('navigational');
    expect(classifyPageRole('/')).toBe('navigational');
    expect(classifyPageRole('/xyz')).toBe('unknown');
    // An explicit pattern overrides the informational heuristic.
    expect(classifyPageRole('/blog/offer', ['/blog/offer'])).toBe('commercial');
  });

  it('matches glob-lite patterns', () => {
    expect(matchesPattern('/products/shoes', '/products/*')).toBe(true);
    expect(matchesPattern('/products', '/products')).toBe(true);
    expect(matchesPattern('/products/shoes', '/products')).toBe(true);
    expect(matchesPattern('/productsxyz', '/products')).toBe(false);
  });

  it('derives readable page labels', () => {
    expect(pageLabel('/')).toBe('Homepage');
    expect(pageLabel('/blog/best-running-shoes')).toBe('best running shoes');
  });
});

describe('reporting windows', () => {
  it('skips Search Console latency so a partial period never reads as a crash', () => {
    const now = new Date('2025-03-12T09:00:00Z');
    const latest = latestAvailableDate('UTC', now);
    expect(latest.toISOString().slice(0, 10)).toBe('2025-03-09');
  });

  it('produces whole Monday-to-Sunday weeks', () => {
    const window = lastCompleteWeek('UTC', new Date('2025-03-12T09:00:00Z'));
    expect(isoWeekday(parseDate(window.current.start))).toBe(1);
    expect(isoWeekday(parseDate(window.current.end))).toBe(7);
    expect(daysBetween(window.current.start, window.current.end)).toBe(7);
    expect(daysBetween(window.previous.start, window.previous.end)).toBe(7);
  });

  it('makes the comparison period immediately precede the current one', () => {
    const window = lastCompleteWeek('UTC', new Date('2025-03-12T09:00:00Z'));
    expect(daysBetween(window.previous.end, window.current.start)).toBe(2);
  });

  it('handles timezones ahead of UTC without shifting the window a day', () => {
    // 08:00 Asia/Karachi on the 12th is 03:00 UTC on the 12th - still the 12th
    // locally, which is what the reporting window must use.
    const now = new Date('2025-03-12T03:00:00Z');
    const karachi = lastCompleteWeek('Asia/Karachi', now);
    const utc = lastCompleteWeek('UTC', now);
    expect(karachi.current.start).toBe(utc.current.start);
  });

  it('builds trailing and explicit windows of equal length', () => {
    const trailing = trailingWindow(28, 'UTC', new Date('2025-03-12T09:00:00Z'));
    expect(daysBetween(trailing.current.start, trailing.current.end)).toBe(28);
    expect(daysBetween(trailing.previous.start, trailing.previous.end)).toBe(28);

    const explicit = explicitWindow('2025-01-01', '2025-01-31');
    expect(daysBetween(explicit.current.start, explicit.current.end)).toBe(31);
    expect(explicit.previous.end).toBe('2024-12-31');
  });

  it('uses a 90-day window for the initial audit', () => {
    const window = initialAuditWindow('UTC', new Date('2025-03-12T09:00:00Z'));
    expect(daysBetween(window.current.start, window.current.end)).toBe(90);
  });

  it('finds the next occurrence of a weekday, never returning today', () => {
    const monday = parseDate('2025-03-10');
    expect(isoWeekday(monday)).toBe(1);
    expect(nextWeekday(1, monday).toISOString().slice(0, 10)).toBe('2025-03-17');
    expect(nextWeekday(3, monday).toISOString().slice(0, 10)).toBe('2025-03-12');
  });

  it('formats human-readable range labels', () => {
    expect(formatRangeLabel({ start: '2025-03-03', end: '2025-03-09' })).toBe(
      'Mar 3 – Mar 9, 2025',
    );
  });

  it('anchors the ISO week to Monday', () => {
    expect(startOfIsoWeek(parseDate('2025-03-12')).toISOString().slice(0, 10)).toBe('2025-03-10');
    expect(startOfIsoWeek(parseDate('2025-03-09')).toISOString().slice(0, 10)).toBe('2025-03-03');
  });

  it('rejects malformed dates rather than silently producing Invalid Date', () => {
    expect(() => parseDate('not-a-date')).toThrow();
    expect(() => parseDate('2025-3-1')).toThrow();
  });
});

describe('numeric helpers', () => {
  it('never returns NaN or Infinity from division', () => {
    expect(ratio(10, 0)).toBe(0);
    expect(ratio(10, 0, -1)).toBe(-1);
    expect(ratio(Number.NaN, 5)).toBe(0);
    expect(ratio(5, 10)).toBe(0.5);
  });

  it('returns null for percent change with no comparable baseline', () => {
    expect(percentChange(10, null)).toBeNull();
    expect(percentChange(10, 0)).toBeNull();
    expect(percentChange(110, 100)).toBe(10);
    expect(percentChange(90, 100)).toBe(-10);
  });

  it('weights position by impressions rather than taking a plain mean', () => {
    // A plain mean would give 30; the impression-weighted value is far lower
    // because almost all impressions sit at position 2.
    const result = weightedMean([
      { value: 2, weight: 10_000 },
      { value: 58, weight: 100 },
    ]);
    expect(result).toBeLessThan(3);
  });

  it('keeps mid-sized opportunities separated under log normalization', () => {
    const small = logNormalize(100, 5_000);
    const medium = logNormalize(5_000, 5_000);
    const large = logNormalize(500_000, 5_000);
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
    // The key property: a huge outlier does not flatten a mid-sized value.
    expect(medium).toBeGreaterThan(0.5);
    expect(logNormalize(0, 5_000)).toBe(0);
  });
});

describe('stable identity', () => {
  it('produces identical ids for identical inputs across runs', () => {
    const a = stableId('p2', '/blog/post', 'best running shoes');
    const b = stableId('p2', '/blog/post', 'best running shoes');
    expect(a).toBe(b);
  });

  it('is insensitive to case and surrounding whitespace', () => {
    expect(stableId('p2', '/blog/post', 'Best Running Shoes')).toBe(
      stableId('p2', '/blog/post', '  best running shoes  '),
    );
  });

  it('distinguishes different inputs', () => {
    expect(stableId('p2', '/a', 'query')).not.toBe(stableId('p2', '/b', 'query'));
  });

  it('ignores undefined parts so optional fields do not change identity', () => {
    expect(stableId('p2', '/a', undefined, 'query')).toBe(stableId('p2', '/a', 'query'));
  });
});

describe('text utilities', () => {
  it('strips stop words when tokenizing', () => {
    expect(tokenize('the best running shoes for flat feet')).toEqual([
      'best',
      'running',
      'shoes',
      'flat',
      'feet',
    ]);
  });

  it('scores similarity between related and unrelated phrases', () => {
    expect(tokenSimilarity('best running shoes', 'best running shoe')).toBeGreaterThan(0.9);
    expect(tokenSimilarity('running shoes', 'kitchen knives')).toBe(0);
  });

  it('truncates on a word boundary where possible', () => {
    expect(truncate('a short string', 40)).toBe('a short string');
    expect(truncate('the quick brown fox jumps over', 20)).toMatch(/…$/);
    expect(truncate('the quick brown fox jumps over', 20).length).toBeLessThanOrEqual(20);
  });
});

describe('credential redaction', () => {
  // Every log line and every error message passes through this. A regression
  // here would leak tokens into terminals, reports and screenshots.
  it('redacts api keys, bearer tokens and secret-shaped fields', () => {
    expect(redact('api_key: sk-abcdef123456')).not.toContain('abcdef123456');
    expect(redact('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9')).not.toContain(
      'eyJhbGciOiJIUzI1NiJ9',
    );
    expect(redact('{"access_token":"ya29.a0AfH6SMB"}')).not.toContain('ya29.a0AfH6SMB');
    expect(redact('{"refresh_token": "1//abc123def"}')).not.toContain('1//abc123def');
    expect(redact('x-api-key=comp_live_9f8a7b6c5d')).not.toContain('9f8a7b6c5d');
  });

  it('leaves a documentation placeholder readable', () => {
    // The setup survey prints the exact `claude mcp add` command a new user
    // copies. Redacting the placeholder inside it hid the instruction itself.
    const command = 'claude mcp add ... --headers "X-API-Key:<your-composio-api-key>"';
    expect(redact(command)).toContain('<your-composio-api-key>');
  });

  it('still redacts a real key that sits where a placeholder could', () => {
    expect(redact('X-API-Key:ak_live_9f8a7b6c5d')).not.toContain('9f8a7b6c5d');
    // A value that merely starts with '<' is not a placeholder.
    expect(redact('X-API-Key:<ak_live_9f8a7b6c5d')).not.toContain('9f8a7b6c5d');
  });

  it('leaves ordinary text untouched', () => {
    const message = 'Collected 1,240 clicks from /blog/post';
    expect(redact(message)).toBe(message);
  });
});

describe('scheduled run plan', () => {
  // resolveHome() prefers CLAUDE_PLUGIN_DATA, which only Claude Code's plugin
  // runtime sets. A bare cron entry or Task Scheduler action never has that
  // variable, so a scheduled job MUST pin SEO_HOME explicitly or it silently
  // resolves a different, empty workspace and finds no site every week.
  it('pins the exact resolved workspace, not left to re-resolve at run time', () => {
    const plan = scheduledRunPlan('/home/user/.seo-consultant', 'example-com');
    expect(plan.posixCommand).toContain('SEO_HOME="/home/user/.seo-consultant"');
    expect(plan.windowsCommand).toContain('set SEO_HOME=/home/user/.seo-consultant');
  });

  it('targets the configured site explicitly, not whatever is active', () => {
    const plan = scheduledRunPlan('/home/user/.seo-consultant', 'example-com');
    expect(plan.command).toContain('--site example-com');
    expect(plan.posixCommand).toContain('--site example-com');
    expect(plan.windowsCommand).toContain('--site example-com');
  });

  it('runs the weekly audit, not a fresh deep one', () => {
    expect(scheduledRunPlan('/home', 'site').command).toContain('audit --weekly');
  });
});

describe('SeoError', () => {
  it('always carries remediation and renders it', () => {
    const error = new SeoError({
      code: 'NOT_CONNECTED',
      message: 'Search Console is not connected.',
      cause: 'No authorized connection was found.',
      remediation: 'Run /seo-connect.',
      stillWorks: ['GA4 traffic analysis'],
    });

    const formatted = error.format();
    expect(formatted).toContain('Search Console is not connected.');
    expect(formatted).toContain('No authorized connection was found.');
    expect(formatted).toContain('Run /seo-connect.');
    expect(formatted).toContain('GA4 traffic analysis');
  });

  it('serializes to a stable JSON shape for --json output', () => {
    const error = new SeoError({
      code: 'RATE_LIMITED',
      message: 'Slow down.',
      remediation: 'Wait a few minutes.',
      retryable: true,
    });
    expect(error.toJSON()).toMatchObject({
      error: 'RATE_LIMITED',
      message: 'Slow down.',
      remediation: 'Wait a few minutes.',
      retryable: true,
    });
  });
});
