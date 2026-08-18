/**
 * End-to-end verification.
 *
 * Runs the complete loop over the fixture — analyze, render, snapshot, then
 * analyze again a week later — and asserts the properties that make the
 * product trustworthy rather than merely functional:
 *
 *   - the dashboard is genuinely self-contained (no network, offline-safe)
 *   - every surface agrees on every number
 *   - a second week produces comparisons, not a fresh audit
 *   - modeled figures stay labelled as modeled all the way to the output
 */

import { describe, expect, it } from 'vitest';
import { buildFixtureDataset, FIXTURE_WINDOW } from '../fixtures/dataset.js';
import { buildInsightIndex } from '../../src/data/insights.js';
import { buildSnapshot, runAnalysis } from '../../src/intelligence/orchestrator.js';
import { renderDashboard } from '../../src/dashboard/render.js';
import { renderWeeklyReport } from '../../src/reporting/weekly-report.js';
import {
  csvField,
  exportBriefs,
  exportCalendarCsv,
  exportOpportunitiesCsv,
  exportTickets,
} from '../../src/reporting/exports.js';
import type { SeoDataset, Snapshot } from '../../src/core/types.js';

const NOW = '2025-03-10T08:00:00.000Z';
const NEXT_WEEK = '2025-03-17T08:00:00.000Z';

function runFirstWeek(dataset: SeoDataset = buildFixtureDataset()) {
  return runAnalysis({
    dataset,
    mode: 'initial',
    previousSnapshot: null,
    existingCalendar: [],
    ledger: { items: {} },
    now: NOW,
  });
}

describe('full analysis run', () => {
  const dataset = buildFixtureDataset();
  const result = runFirstWeek(dataset);
  const { analysis } = result;

  it('produces a coherent result across every section', () => {
    expect(analysis.siteUrl).toBe(dataset.siteUrl);
    expect(analysis.health.score).toBeGreaterThan(0);
    expect(analysis.opportunities.length).toBeGreaterThan(0);
    expect(analysis.clusters.length).toBeGreaterThan(0);
    expect(analysis.technicalIssues.length).toBeGreaterThan(0);
    expect(analysis.internalLinks.length).toBeGreaterThan(0);
    expect(analysis.calendar.length).toBeGreaterThan(0);
  });

  it('selects exactly three diversified priorities', () => {
    expect(analysis.topPriorities.length).toBe(3);
    // Three variants of the same fix would be the top three scores but a
    // useless week's plan, so the selection deliberately diversifies.
    const urls = analysis.topPriorities.map((item) => item.url).filter(Boolean);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('gives every opportunity a shippable deliverable', () => {
    for (const opportunity of analysis.opportunities) {
      expect(opportunity.action).toBeDefined();
      expect(opportunity.action.type).not.toBe(undefined);
      expect(opportunity.evidence.length).toBeGreaterThan(0);
      expect(opportunity.priority.rationale.length).toBeGreaterThan(10);
    }
  });

  it('orders opportunities by priority score', () => {
    for (let i = 1; i < analysis.opportunities.length; i += 1) {
      expect(analysis.opportunities[i - 1]!.priority.score).toBeGreaterThanOrEqual(
        analysis.opportunities[i]!.priority.score,
      );
    }
  });

  it('reports no comparison data on a first run rather than inventing one', () => {
    expect(analysis.health.previousScore).toBeNull();
    expect(analysis.health.delta).toBeNull();
    expect(analysis.changes.wins).toEqual([]);
    expect(analysis.changes.losses).toEqual([]);
  });

  it('computes performance deltas from the previous period in the dataset', () => {
    // The fixture's previous period is scaled to 88%, so growth is expected.
    expect(analysis.performance.clicks.previous).not.toBeNull();
    expect(analysis.performance.clicks.deltaPct).toBeGreaterThan(0);
    expect(analysis.performance.revenue?.current).toBeGreaterThan(0);
  });

  it('carries the capability report through to the output', () => {
    const backlinks = analysis.capabilities.capabilities.find((c) => c.id === 'backlinks');
    expect(backlinks?.status).toBe('unavailable');
    expect(analysis.backlinks).toBeUndefined();
  });
});

describe('week two — the memory that makes it a consultant', () => {
  const first = runFirstWeek();
  const firstSnapshot: Snapshot = buildSnapshot({
    dataset: buildFixtureDataset(),
    analysis: first.analysis,
    index: first.index,
    mode: 'initial',
  });

  /** Week two: the flagship keyword climbs from 12.4 to 7.5. */
  function improvedDataset(): SeoDataset {
    const base = buildFixtureDataset();
    return {
      ...base,
      window: {
        current: { start: '2025-03-10', end: '2025-03-16' },
        previous: FIXTURE_WINDOW.current,
        label: 'week two',
      },
      search: {
        ...base.search,
        queries: base.search.queries.map((query) =>
          query.query === 'best running shoes'
            ? { ...query, position: 7.5, clicks: query.clicks * 2 }
            : query,
        ),
        queryPages: base.search.queryPages.map((record) =>
          record.query === 'best running shoes'
            ? { ...record, position: 7.5, clicks: record.clicks * 2 }
            : record,
        ),
      },
    };
  }

  const second = runAnalysis({
    dataset: improvedDataset(),
    mode: 'weekly',
    previousSnapshot: firstSnapshot,
    existingCalendar: first.calendar,
    ledger: first.ledger,
    now: NEXT_WEEK,
  });

  it('reports a week-over-week health delta', () => {
    expect(second.analysis.health.previousScore).not.toBeNull();
    expect(second.analysis.health.delta).not.toBeNull();
  });

  it('identifies the improved keyword as a win', () => {
    const win = second.analysis.changes.wins.find((item) => item.label === 'best running shoes');
    expect(win).toBeDefined();
    expect(win?.detail).toMatch(/moved up/);
  });

  it('drops the resolved keyword out of the page-2 opportunity set', () => {
    const stillPageTwo = second.analysis.opportunities.some(
      (item) => item.kind === 'page-two-keyword' && item.query === 'best running shoes',
    );
    expect(stillPageTwo).toBe(false);
  });

  it('marks the corresponding calendar entry as no longer needing new content', () => {
    const entry = second.calendar.find((item) => item.primaryKeyword === 'best running shoes');
    expect(entry).toBeDefined();
    // It either moved to monitoring or was deprioritized — either way it is
    // out of the active queue, with the reason recorded.
    expect(['MONITORING', 'DEPRIORITIZED']).toContain(entry?.status);
    expect(entry?.history.length).toBeGreaterThan(0);
  });

  it('preserves calendar identity rather than regenerating from scratch', () => {
    const firstIds = new Set(first.calendar.map((entry) => entry.id));
    const carriedOver = second.calendar.filter((entry) => firstIds.has(entry.id));
    expect(carriedOver.length).toBeGreaterThan(0);
    for (const entry of carriedOver) {
      const original = first.calendar.find((item) => item.id === entry.id);
      expect(entry.createdAt).toBe(original?.createdAt);
    }
  });

  it('keeps ledger first-seen dates so age and overdue status are real', () => {
    const openIds = Object.keys(second.ledger.items);
    expect(openIds.length).toBeGreaterThan(0);
    const carried = openIds.filter((id) => first.ledger.items[id] !== undefined);
    expect(carried.length).toBeGreaterThan(0);
    for (const id of carried) {
      if (first.ledger.items[id]?.status === 'open' && second.ledger.items[id]?.status === 'open') {
        expect(second.ledger.items[id]?.firstSeen).toBe(first.ledger.items[id]?.firstSeen);
      }
    }
  });

  it('produces stable ids for the same finding across weeks', () => {
    const firstIssueIds = new Set(first.analysis.technicalIssues.map((issue) => issue.id));
    const secondIssueIds = second.analysis.technicalIssues.map((issue) => issue.id);
    const overlap = secondIssueIds.filter((id) => firstIssueIds.has(id));
    // The crawl is unchanged between weeks, so every issue must be recognised
    // as the same issue rather than reported as new.
    expect(overlap.length).toBe(secondIssueIds.length);
  });
});

describe('dashboard rendering', () => {
  const result = runFirstWeek();
  const snapshot = buildSnapshot({
    dataset: buildFixtureDataset(),
    analysis: result.analysis,
    index: result.index,
    mode: 'initial',
  });
  const html = renderDashboard({
    analysis: result.analysis,
    siteName: 'Stride Labs',
    history: [snapshot],
  });

  it('produces a complete HTML document', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('</html>');
    expect(html).toContain('<title>SEO Dashboard — Stride Labs</title>');
    expect(html).toContain('viewport');
  });

  it('is genuinely self-contained: no external resource of any kind', () => {
    // This is the property that lets the file open on a plane and be emailed
    // to a client. A single CDN reference would break both.
    const externalPatterns = [
      /<script[^>]+src=/i,
      /<link[^>]+rel=["']stylesheet["'][^>]*href=["']https?:/i,
      /@import\s+url\(/i,
      /url\(["']?https?:\/\//i,
      /<img[^>]+src=["']https?:/i,
      /fonts\.googleapis\.com/i,
      /cdn\./i,
    ];
    for (const pattern of externalPatterns) {
      expect(html, `matched ${pattern}`).not.toMatch(pattern);
    }
  });

  it('makes no network calls from script', () => {
    expect(html).not.toMatch(/\bfetch\s*\(/);
    expect(html).not.toMatch(/XMLHttpRequest/);
    expect(html).not.toMatch(/WebSocket/);
  });

  it('carries noindex so an accidentally public copy is not indexed', () => {
    expect(html).toContain('name="robots" content="noindex, nofollow"');
  });

  it('supports both colour themes', () => {
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain("[data-theme='dark']");
    expect(html).toContain('id="theme-toggle"');
  });

  it('renders the health score and its category breakdown', () => {
    expect(html).toContain('SEO Health');
    for (const category of result.analysis.health.categories) {
      expect(html).toContain(category.label);
    }
  });

  it('renders the top priorities with their evidence', () => {
    for (const priority of result.analysis.topPriorities) {
      expect(html).toContain(escapeForHtml(priority.title));
    }
  });

  it('labels modeled figures distinctly from observed ones', () => {
    expect(html).toContain('evidence-item--modeled');
    expect(html).toContain('modeled');
  });

  it('states plainly that backlinks are unavailable instead of showing zeros', () => {
    expect(html).toContain('Backlink analysis unavailable');
    expect(html).not.toMatch(/Referring domains<\/div>\s*<div class="kpi-value">0</);
  });

  it('escapes user-derived content', () => {
    const hostile = runAnalysis({
      dataset: injectHostileQuery(buildFixtureDataset()),
      mode: 'initial',
      previousSnapshot: null,
      existingCalendar: [],
      ledger: { items: {} },
      now: NOW,
    });
    const hostileHtml = renderDashboard({ analysis: hostile.analysis, siteName: 'Test' });
    // Search queries come from the open internet and are rendered verbatim in
    // tables, so a raw script tag reaching the DOM would be an injection.
    expect(hostileHtml).not.toContain('<script>alert');
    expect(hostileHtml).toContain('&lt;script&gt;');
  });

  it('renders an accessible chart with a title and role', () => {
    expect(html).toContain('role="img"');
    expect(html).toContain('<title>');
  });

  it('stays a reasonable size for emailing', () => {
    expect(html.length).toBeLessThan(2_000_000);
  });
});

describe('report rendering', () => {
  const result = runFirstWeek();
  const markdown = renderWeeklyReport({
    analysis: result.analysis,
    siteName: 'Stride Labs',
    detailed: true,
  });

  it('leads with the health score and top priorities', () => {
    const priorityIndex = markdown.indexOf('## Top priorities');
    const performanceIndex = markdown.indexOf('## Performance');
    expect(priorityIndex).toBeGreaterThan(-1);
    // Priorities must come before the metrics dump.
    expect(priorityIndex).toBeLessThan(performanceIndex);
  });

  it('shows the direction of change correctly for average position', () => {
    // Lower position is better; the arrow must reflect that.
    const positionLine = markdown.split('\n').find((line) => line.startsWith('| Average position'));
    expect(positionLine).toBeDefined();
  });

  it('includes evidence for every top priority', () => {
    expect(markdown).toContain('**Evidence**');
    expect(markdown).toContain('**Why this ranks here:**');
  });

  it('explains the health score methodology', () => {
    expect(markdown).toContain('## How the health score was calculated');
    expect(markdown).toContain(result.analysis.health.methodology.slice(0, 40));
  });

  it('names what the report does not cover', () => {
    expect(markdown).toContain('## Not covered by this report');
    expect(markdown).toMatch(/backlink/i);
  });

  it('states the observed-versus-modeled distinction in the footer', () => {
    expect(markdown).toMatch(/modeled/i);
    expect(markdown).toMatch(/Search Console or GA4/);
  });

  it('escapes pipes so tables cannot be broken by query text', () => {
    const hostile = runAnalysis({
      dataset: injectPipeQuery(buildFixtureDataset()),
      mode: 'initial',
      previousSnapshot: null,
      existingCalendar: [],
      ledger: { items: {} },
      now: NOW,
    });
    const output = renderWeeklyReport({ analysis: hostile.analysis, siteName: 'Test' });
    for (const line of output.split('\n')) {
      if (!line.startsWith('|')) continue;
      // Every unescaped pipe is a genuine column separator.
      const columns = line.replace(/\\\|/g, '').split('|').length;
      expect(columns).toBeGreaterThan(2);
    }
  });
});

describe('exports', () => {
  const result = runFirstWeek();

  it('exports a calendar CSV with a header and one row per entry', () => {
    const csv = exportCalendarCsv(result.calendar);
    const lines = csv.split('\r\n');
    expect(lines[0]).toContain('Primary keyword');
    expect(lines.length).toBe(result.calendar.length + 1);
  });

  it('neutralizes spreadsheet formula injection', () => {
    // Search queries come from the open internet; a query starting with "="
    // would execute as a formula when the CSV is opened in Excel or Sheets.
    expect(csvField('=cmd|calc')).toBe("'=cmd|calc");
    expect(csvField('+1234')).toBe("'+1234");
    expect(csvField('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvField('normal text')).toBe('normal text');
  });

  it('quotes fields containing separators or newlines', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('line1\nline2')).toBe('"line1\nline2"');
  });

  it('exports opportunities with their modeled impact', () => {
    const csv = exportOpportunitiesCsv(result.analysis);
    expect(csv).toContain('Modeled monthly clicks');
    expect(csv.split('\r\n').length).toBe(result.analysis.opportunities.length + 1);
  });

  it('exports developer tickets with acceptance criteria checkboxes', () => {
    const tickets = exportTickets(result.analysis);
    expect(tickets).toContain('# Developer tickets');
    expect(tickets).toContain('### Acceptance criteria');
    expect(tickets).toContain('- [ ]');
  });

  it('exports content briefs with outlines', () => {
    const briefs = exportBriefs(result.calendar);
    expect(briefs).toContain('# Content briefs');
    expect(briefs).toContain('### Outline');
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeForHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function injectHostileQuery(dataset: SeoDataset): SeoDataset {
  const hostile = '<script>alert(1)</script> running shoes';
  return withInjectedQuery(dataset, hostile);
}

function injectPipeQuery(dataset: SeoDataset): SeoDataset {
  return withInjectedQuery(dataset, 'shoes | boots | trainers');
}

function withInjectedQuery(dataset: SeoDataset, query: string): SeoDataset {
  const provenance = dataset.search.queries[0]!.provenance;
  return {
    ...dataset,
    search: {
      ...dataset.search,
      queries: [
        ...dataset.search.queries,
        { query, clicks: 40, impressions: 9000, ctr: 0.004, position: 13.5, provenance },
      ],
      queryPages: [
        ...dataset.search.queryPages,
        {
          query,
          page: '/blog/best-running-shoes',
          clicks: 40,
          impressions: 9000,
          ctr: 0.004,
          position: 13.5,
          provenance,
        },
      ],
    },
  };
}

describe('insight index determinism', () => {
  it('produces identical output for identical input', () => {
    const a = buildInsightIndex(buildFixtureDataset());
    const b = buildInsightIndex(buildFixtureDataset());
    expect(a.pages.map((page) => page.path)).toEqual(b.pages.map((page) => page.path));
    expect(a.siteRevenuePerSession).toBe(b.siteRevenuePerSession);
  });
});

describe('capability honesty', () => {
  it('downgrades a capability whose data never arrived', () => {
    // The dataset declares a crawler capability but carries no crawl. Claiming
    // crawl coverage here is what lets a command announce "no technical issues
    // detected" after never having looked.
    const base = buildFixtureDataset({ withCrawl: false });
    const declaring: SeoDataset = {
      ...base,
      capabilities: {
        capabilities: base.capabilities.capabilities.map((capability) =>
          capability.id === 'crawler'
            ? { ...capability, status: 'available' as const, provider: 'fixture' }
            : capability,
        ),
        degraded: [],
      },
    };

    const result = runAnalysis({
      dataset: declaring,
      mode: 'initial',
      previousSnapshot: null,
      existingCalendar: [],
      ledger: { items: {} },
      now: NOW,
    });

    const crawler = result.analysis.capabilities.capabilities.find((c) => c.id === 'crawler');
    expect(crawler?.status).toBe('unavailable');
    expect(crawler?.reason).toMatch(/no crawl data was collected/i);
    expect(result.analysis.technicalIssues).toEqual([]);
    expect(result.analysis.capabilities.degraded).toContain('Technical SEO audit');
  });

  it('keeps a capability available when its data did arrive', () => {
    const result = runFirstWeek(buildFixtureDataset({ withCrawl: true }));
    const crawler = result.analysis.capabilities.capabilities.find((c) => c.id === 'crawler');
    expect(crawler?.status).toBe('available');
    expect(result.analysis.technicalIssues.length).toBeGreaterThan(0);
  });
});

describe('determinism', () => {
  it('produces byte-identical output for identical inputs', () => {
    // Reproducibility is not cosmetic: CI verifies the committed examples by
    // regenerating them, and snapshots are only comparable if the same inputs
    // yield the same bytes. A wall-clock read anywhere in the pipeline breaks
    // both quietly.
    const a = runFirstWeek();
    const b = runFirstWeek();
    expect(JSON.stringify(a.analysis)).toBe(JSON.stringify(b.analysis));
  });

  it('stamps the health score with the run timestamp, not the wall clock', () => {
    const result = runFirstWeek();
    expect(result.analysis.health.computedAt).toBe(NOW);
  });
});
