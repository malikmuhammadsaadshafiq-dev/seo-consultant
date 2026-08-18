#!/usr/bin/env node
/**
 * Regenerate the example artifacts in `examples/` from the synthetic fixture.
 *
 * Every example in this repository is produced by the real pipeline over
 * fabricated data for a fictional retailer. Nothing here is hand-written, and
 * no real customer data is used — so the examples are always an honest
 * representation of what the tool actually outputs, and they cannot drift from
 * the code the way hand-maintained screenshots do.
 *
 * Run with: npm run examples   (requires `npm run build` first)
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const distEntry = join(root, 'dist', 'index.js');

if (!existsSync(distEntry)) {
  console.error('✗ dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const {
  runAnalysis,
  buildSnapshot,
  renderDashboard,
  renderWeeklyReport,
  exportCalendarCsv,
  exportTickets,
  exportBriefs,
} = await import(new URL('../dist/index.js', import.meta.url).href);

const { buildFixtureDataset } = await import(
  new URL('../dist/examples/fixture.js', import.meta.url).href
);

const outDir = join(root, 'examples');
await mkdir(outDir, { recursive: true });

const NOW = '2025-03-10T08:00:00.000Z';
const NEXT = '2025-03-17T08:00:00.000Z';

// --- Week one: the initial audit -------------------------------------------
const week1Dataset = buildFixtureDataset();
const week1 = runAnalysis({
  dataset: week1Dataset,
  mode: 'initial',
  previousSnapshot: null,
  existingCalendar: [],
  ledger: { items: {} },
  now: NOW,
});
const week1Snapshot = buildSnapshot({
  dataset: week1Dataset,
  analysis: week1.analysis,
  index: week1.index,
  mode: 'initial',
});

// --- Week two: the flagship keyword climbs, so the plan must react ----------
//
// The improvement is applied consistently across the query, query-page and
// page slices. Mutating only the query slice would leave the page-level
// position untouched, and the health score would not move - which would make
// the example quietly incoherent.
const week2Dataset = (() => {
  const base = buildFixtureDataset();
  const FLAGSHIP = 'best running shoes';
  const FLAGSHIP_PAGE = '/blog/best-running-shoes';

  const improveQuery = (record) =>
    record.query === FLAGSHIP
      ? { ...record, position: 7.5, clicks: Math.round(record.clicks * 1.9) }
      : record;

  const improvePage = (record) =>
    record.page === FLAGSHIP_PAGE
      ? {
          ...record,
          position: Math.max(7.8, record.position - 4.4),
          clicks: Math.round(record.clicks * 1.6),
        }
      : record;

  const pages = base.search.pages.map(improvePage);
  const clicks = pages.reduce((acc, page) => acc + page.clicks, 0);
  const impressions = pages.reduce((acc, page) => acc + page.impressions, 0);

  return {
    ...base,
    window: {
      current: { start: '2025-03-10', end: '2025-03-16' },
      previous: { start: '2025-03-03', end: '2025-03-09' },
      label: 'last complete week vs the week before',
    },
    // Week one becomes week two's comparison baseline.
    searchPrevious: base.search,
    analyticsPrevious: base.analytics,
    search: {
      ...base.search,
      queries: base.search.queries.map(improveQuery),
      queryPages: base.search.queryPages.map((record) => improvePage(improveQuery(record))),
      pages,
      totals: {
        clicks,
        impressions,
        ctr: impressions > 0 ? clicks / impressions : 0,
        position:
          impressions > 0
            ? pages.reduce((acc, page) => acc + page.position * page.impressions, 0) / impressions
            : 0,
      },
    },
  };
})();

const week2 = runAnalysis({
  dataset: week2Dataset,
  mode: 'weekly',
  previousSnapshot: week1Snapshot,
  existingCalendar: week1.calendar,
  ledger: week1.ledger,
  now: NEXT,
});
const week2Snapshot = buildSnapshot({
  dataset: week2Dataset,
  analysis: week2.analysis,
  index: week2.index,
  mode: 'weekly',
});

const history = [week1Snapshot, week2Snapshot];

const artifacts = {
  'dashboard.html': renderDashboard({
    analysis: week2.analysis,
    siteName: 'Stride Labs',
    history,
  }),
  'initial-audit.md': renderWeeklyReport({
    analysis: week1.analysis,
    siteName: 'Stride Labs',
    detailed: true,
  }),
  'weekly-report.md': renderWeeklyReport({
    analysis: week2.analysis,
    siteName: 'Stride Labs',
  }),
  'content-calendar.csv': exportCalendarCsv(week2.calendar),
  'developer-tickets.md': exportTickets(week2.analysis),
  'content-briefs.md': exportBriefs(week2.calendar),
  'analysis.json': `${JSON.stringify(week2.analysis, null, 2)}\n`,
};

for (const [name, contents] of Object.entries(artifacts)) {
  await writeFile(join(outDir, name), contents, 'utf8');
  const size = (contents.length / 1024).toFixed(1);
  console.log(`  ✓ examples/${name}  (${size} KB)`);
}

await writeFile(
  join(outDir, 'README.md'),
  `# Example output

Every file here is generated by the real pipeline from the synthetic fixture in
\`src/examples/fixture.ts\`, for a fictional running-shoe retailer called
Stride Labs. **No real customer data appears in this repository.**

Regenerate with:

\`\`\`bash
npm run build && npm run examples
\`\`\`

| File | What it shows |
| --- | --- |
| [\`dashboard.html\`](dashboard.html) | The self-contained HTML dashboard. Open it directly in a browser. |
| [\`initial-audit.md\`](initial-audit.md) | A deep first-run audit, with the full appendix. |
| [\`weekly-report.md\`](weekly-report.md) | The Monday report for week two, including week-over-week changes. |
| [\`content-calendar.csv\`](content-calendar.csv) | The persistent content plan, as exported for a spreadsheet. |
| [\`developer-tickets.md\`](developer-tickets.md) | Technical issues as tickets with acceptance criteria. |
| [\`content-briefs.md\`](content-briefs.md) | Full briefs for each queued piece of content. |
| [\`analysis.json\`](analysis.json) | The complete machine-readable analysis object. |

## What the two weeks demonstrate

Week one establishes the baseline. In week two the keyword *best running shoes*
climbs from position 12.4 to 7.5, and the system reacts the way a consultant
would rather than the way a report generator would:

- it appears under **Wins**, with the movement quantified
- it **drops out** of the page-2 opportunity set
- its content-calendar entry moves to **MONITORING**, with the reason recorded

That last behaviour is the point of the whole product: the plan changes because
the data changed.
`,
  'utf8',
);
console.log('  ✓ examples/README.md');
console.log(
  `\nHealth: week 1 = ${week1.analysis.health.score}, week 2 = ${week2.analysis.health.score}`,
);
console.log(
  `Opportunities: ${week2.analysis.opportunities.length}, calendar: ${week2.calendar.length}`,
);
