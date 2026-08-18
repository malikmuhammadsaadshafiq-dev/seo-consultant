/**
 * Skill 8 - The live SEO dashboard.
 *
 * Produces one self-contained HTML file: no CDN, no build step, no network
 * access required. It has to open from a laptop on a plane and still be
 * something an agency would put in front of a client.
 *
 * Structure follows the order a reader actually needs:
 *   health -> what changed -> what to do -> the detail behind each claim.
 *
 * Every number rendered here comes from the `AnalysisResult`. The dashboard
 * has no analysis logic of its own, which is what guarantees it agrees with
 * the markdown report and the content calendar.
 */

import type {
  AnalysisResult,
  CalendarEntry,
  Evidence,
  HealthCategory,
  MetricDelta,
  Opportunity,
  Snapshot,
  TechnicalIssue,
} from '../core/types.js';
import { formatRangeLabel } from '../core/dates.js';
import {
  formatCompact,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatSigned,
  round,
  sum,
  take,
} from '../core/util.js';
import { capabilityLabel } from '../integrations/capabilities.js';
import { calendarStats } from '../intelligence/calendar.js';
import { BRAND_MARK_SVG, ICONS } from './icons.js';
import {
  escapeXml as esc,
  renderDistributionBar,
  renderGauge,
  renderScoreBar,
  renderSparkline,
  renderTrendChart,
  type TrendSeries,
} from './charts.js';
import { DASHBOARD_STYLES } from './styles.js';
import { DASHBOARD_SCRIPT } from './script.js';

export interface DashboardOptions {
  readonly analysis: AnalysisResult;
  readonly siteName: string;
  /** Historical snapshots, oldest first, for trend charts. */
  readonly history?: readonly Snapshot[];
}

export function renderDashboard(options: DashboardOptions): string {
  const { analysis, siteName } = options;
  const history = options.history ?? [];

  return `<!doctype html>
<html lang="en" data-theme="">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>SEO Dashboard — ${esc(siteName)}</title>
<style>${DASHBOARD_STYLES}</style>
</head>
<body>
${renderTopbar(options)}
<main class="shell">
  ${renderHealthAndKpis(analysis, history)}
  ${renderPrioritiesSection(analysis)}
  ${renderTrends(analysis, history)}
  ${renderOpportunitiesSection(analysis)}
  ${renderContentSection(analysis)}
  ${renderTechnicalSection(analysis)}
  ${renderLinkingSection(analysis)}
  ${renderClustersSection(analysis)}
  ${renderBacklinksSection(analysis)}
  ${renderCapabilitiesSection(analysis)}
  ${renderFooter(analysis)}
</main>
<script>${DASHBOARD_SCRIPT}</script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Topbar
// ---------------------------------------------------------------------------

function renderTopbar(options: DashboardOptions): string {
  const { analysis, siteName } = options;
  return `
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      ${BRAND_MARK_SVG}
      <div class="brand-text">
        <div class="brand-title">${esc(siteName)}</div>
        <div class="brand-sub">${esc(formatRangeLabel(analysis.window.current))} · ${analysis.mode === 'initial' ? 'Initial audit' : 'Weekly report'}</div>
      </div>
    </div>
    <div class="topbar-spacer"></div>
    <div class="topbar-actions">
      <button class="icon-button" id="theme-toggle" type="button" aria-label="Toggle colour theme" title="Toggle colour theme">${ICONS.theme}</button>
      <button class="icon-button" id="print-button" type="button" aria-label="Print or save as PDF" title="Print or save as PDF">${ICONS.print}</button>
    </div>
  </div>
</header>`.trim();
}

// ---------------------------------------------------------------------------
// Health + KPIs
// ---------------------------------------------------------------------------

function renderHealthAndKpis(analysis: AnalysisResult, history: readonly Snapshot[]): string {
  const { health, performance } = analysis;
  const currency = performance.currency ?? 'USD';

  const kpis = [
    kpiCard(
      'Organic clicks',
      performance.clicks,
      formatNumber,
      history.map((s) => s.totals.clicks),
    ),
    kpiCard(
      'Impressions',
      performance.impressions,
      formatNumber,
      history.map((s) => s.totals.impressions),
    ),
    kpiCard(
      'CTR',
      performance.ctr,
      (value) => formatPercent(value),
      history.map((s) => s.totals.ctr),
    ),
    kpiCard(
      'Avg. position',
      performance.position,
      (value) => round(value, 1).toString(),
      history.map((s) => s.totals.position),
      true,
    ),
  ];
  if (performance.sessions) {
    kpis.push(
      kpiCard(
        'Organic sessions',
        performance.sessions,
        formatNumber,
        history.map((s) => s.analyticsTotals?.sessions ?? 0),
      ),
    );
  }
  if (performance.conversions) {
    kpis.push(
      kpiCard(
        'Conversions',
        performance.conversions,
        (value) => formatNumber(round(value, 0)),
        history.map((s) => s.analyticsTotals?.conversions ?? 0),
      ),
    );
  }
  if (performance.revenue && performance.revenue.current > 0) {
    kpis.push(
      kpiCard(
        'Revenue',
        performance.revenue,
        (value) => formatCurrency(value, currency),
        history.map((s) => s.analyticsTotals?.revenue ?? 0),
      ),
    );
  }

  return `
<section class="section" id="overview">
  <h2 class="section-title">Overview</h2>
  <div class="grid grid--split">
    <div class="card">
      <div class="card-head"><h2>SEO Health</h2></div>
      <div class="card-body">
        ${renderGauge(health.score, health.grade, health.delta)}
        <div class="category-list" style="margin-top:20px">
          ${health.categories.map(renderCategory).join('')}
        </div>
        <details style="margin-top:16px">
          <summary>How this score is calculated</summary>
          <div class="details-body">${esc(health.methodology)}</div>
        </details>
      </div>
    </div>
    <div>
      <div class="grid grid--kpi">${kpis.join('')}</div>
      ${renderDistributionCard(analysis)}
    </div>
  </div>
</section>`.trim();
}

function kpiCard(
  label: string,
  metric: MetricDelta,
  format: (value: number) => string,
  historyValues: readonly number[],
  lowerIsBetter = false,
): string {
  const improved =
    metric.delta === null ? null : lowerIsBetter ? metric.delta < 0 : metric.delta > 0;

  const deltaClass =
    metric.delta === null || metric.delta === 0 ? 'flat' : improved ? 'up' : 'down';
  const deltaText =
    metric.deltaPct === null
      ? 'no prior period'
      : `${metric.delta === 0 ? '' : improved ? '▲' : '▼'} ${formatSigned(metric.deltaPct)}%`;

  const values = historyValues.filter((value) => Number.isFinite(value));
  const spark = values.length >= 2 ? renderSparkline(values, improved ?? true) : '';

  return `
<div class="card kpi">
  <div class="kpi-label">${esc(label)}</div>
  <div class="kpi-value">${esc(format(metric.current))}</div>
  <div class="kpi-foot">
    <span class="kpi-delta kpi-delta--${deltaClass}">${deltaText}</span>
    ${spark}
  </div>
</div>`.trim();
}

function renderCategory(category: HealthCategory): string {
  const scoreText = category.measured ? `${round(category.score, 0)}` : '—';
  const weightText = category.measured
    ? `${round(category.weight * 100, 0)}% weight`
    : 'not measured';
  return `
<div class="category">
  <span class="category-name">${esc(category.label)}</span>
  <span class="category-score">${scoreText}<span style="opacity:.55;font-weight:500"> · ${weightText}</span></span>
  <div class="category-bar-wrap">${renderScoreBar(category.score, category.measured)}</div>
  <span class="category-explain">${esc(category.explanation)}</span>
</div>`.trim();
}

function renderDistributionCard(analysis: AnalysisResult): string {
  // Rebuilt from the snapshot-equivalent view held on the analysis result.
  const buckets = [
    { label: 'Positions 1–3', value: 0, tone: 'top3' },
    { label: 'Positions 4–10', value: 0, tone: 'page1' },
    { label: 'Positions 11–20', value: 0, tone: 'page2' },
    { label: 'Beyond 20', value: 0, tone: 'beyond' },
  ];

  for (const opportunity of analysis.opportunities) {
    void opportunity;
  }
  // The distribution is derived from the health inputs, which carry the exact
  // impression counts per bucket so the two surfaces cannot disagree.
  const visibility = analysis.health.categories.find((category) => category.id === 'visibility');
  if (visibility) {
    const readValue = (label: string): number => {
      const input = visibility.inputs.find((item) => item.label === label);
      return input ? parseCompact(String(input.value)) : 0;
    };
    buckets[0]!.value = readValue('Impressions in positions 1-3');
    buckets[1]!.value = readValue('Impressions in positions 4-10');
    buckets[2]!.value = readValue('Impressions in positions 11-20');
    const total = analysis.performance.impressions.current;
    buckets[3]!.value = Math.max(
      0,
      total - buckets[0]!.value - buckets[1]!.value - buckets[2]!.value,
    );
  }

  return `
<div class="card" style="margin-top:16px">
  <div class="card-head">
    <h2>Where impressions rank</h2>
    <span class="card-note">Share of total impressions by position band</span>
  </div>
  <div class="card-body">${renderDistributionBar(buckets)}</div>
</div>`.trim();
}

/** Reverse `formatCompact` well enough for internal round-tripping. */
function parseCompact(value: string): number {
  const match = /^([\d.]+)([KMB])?$/.exec(value.trim());
  if (!match) return Number.parseFloat(value.replace(/,/g, '')) || 0;
  const base = Number.parseFloat(match[1] ?? '0');
  const multiplier = { K: 1e3, M: 1e6, B: 1e9 }[match[2] ?? ''] ?? 1;
  return base * multiplier;
}

// ---------------------------------------------------------------------------
// Priorities
// ---------------------------------------------------------------------------

function renderPrioritiesSection(analysis: AnalysisResult): string {
  if (analysis.topPriorities.length === 0) {
    return `
<section class="section" id="priorities">
  <h2 class="section-title">Do this next</h2>
  <div class="empty">${ICONS.check}<strong>No actionable opportunities found</strong><p>Search Console did not surface anything above the reporting thresholds this period.</p></div>
</section>`.trim();
  }

  return `
<section class="section" id="priorities">
  <h2 class="section-title">Do this next</h2>
  <div class="priority-list">
    ${analysis.topPriorities.map((opportunity, index) => renderPriority(opportunity, index + 1)).join('')}
  </div>
</section>`.trim();
}

function renderPriority(opportunity: Opportunity, rank: number): string {
  return `
<article class="priority">
  <div class="priority-rank">${rank}</div>
  <div>
    <div class="priority-title">${esc(opportunity.title)}</div>
    <p class="priority-summary">${esc(opportunity.summary)}</p>
    <div class="priority-meta">
      <span class="badge badge--${opportunity.priority.priority}">${opportunity.priority.priority}</span>
      <span class="badge badge--${opportunity.state}">${opportunity.state}</span>
      <span class="pill">Effort <strong>${opportunity.priority.effort}</strong></span>
      ${opportunity.priority.estimatedMonthlyClicks ? `<span class="pill">Modeled <strong>+${formatCompact(opportunity.priority.estimatedMonthlyClicks)} clicks/mo</strong></span>` : ''}
      ${opportunity.url ? `<span class="pill mono">${esc(opportunity.url)}</span>` : ''}
    </div>
    ${renderEvidence(opportunity.evidence)}
    ${opportunity.priority.rationale ? `<p class="rationale">${esc(opportunity.priority.rationale)}</p>` : ''}
    ${renderActionDetails(opportunity)}
  </div>
</article>`.trim();
}

function renderEvidence(evidence: readonly Evidence[]): string {
  if (evidence.length === 0) return '';
  return `<div class="evidence">${evidence
    .map((item) => {
      const modeled = item.confidence === 'modeled' || item.confidence === 'inferred';
      return `<div class="evidence-item${modeled ? ' evidence-item--modeled' : ''}">
        <span class="evidence-label">${esc(item.label)}</span>
        <span class="evidence-value">${esc(String(item.value))}</span>
      </div>`;
    })
    .join('')}</div>`;
}

/** Render the shippable deliverable as an expandable disclosure. */
function renderActionDetails(opportunity: Opportunity): string {
  const action = opportunity.action;

  if (action.type === 'page-optimization') {
    const o = action.optimization;
    return `
<details>
  <summary>${ICONS.wrench} Ship the fix</summary>
  <div class="details-body">
    <h4>Title tag</h4>
    ${o.currentTitle ? `<p style="color:var(--text-muted)">Current: ${esc(o.currentTitle)}</p>` : ''}
    <div class="copy-block">${esc(o.suggestedTitle)}</div>
    <h4>H1</h4>
    <div class="copy-block">${esc(o.suggestedH1)}</div>
    <h4>Meta description</h4>
    <div class="copy-block">${esc(o.suggestedMetaDescription)}</div>
    ${o.headingsToAdd.length > 0 ? `<h4>Sections to add</h4><ul>${o.headingsToAdd.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
    ${o.contentGaps.length > 0 ? `<h4>Content gaps to close</h4><ul>${o.contentGaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
    ${o.internalLinksToAdd.length > 0 ? `<h4>Internal links to add</h4><ul>${o.internalLinksToAdd.map((l) => `<li><code>${esc(l.targetUrl)}</code> — anchor "${esc(l.anchorText)}". ${esc(l.reason)}</li>`).join('')}</ul>` : ''}
    ${o.ctaRecommendation ? `<h4>Call to action</h4><p>${esc(o.ctaRecommendation)}</p>` : ''}
  </div>
</details>`.trim();
  }

  if (action.type === 'dev-ticket') {
    const t = action.ticket;
    return `
<details>
  <summary>${ICONS.ticket} Developer ticket <code>${esc(t.id)}</code></summary>
  <div class="details-body">
    <h4>Problem</h4><p>${esc(t.problem)}</p>
    <h4>Expected behaviour</h4><p>${esc(t.expectedBehavior)}</p>
    <h4>Acceptance criteria</h4>
    <ul class="checklist">${t.acceptanceCriteria.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
    <h4>Affected URLs (${t.affectedUrls.length})</h4>
    <ul>${take(t.affectedUrls, 12)
      .map((u) => `<li><code>${esc(u)}</code></li>`)
      .join('')}</ul>
    ${t.affectedUrls.length > 12 ? `<p style="color:var(--text-muted)">and ${t.affectedUrls.length - 12} more</p>` : ''}
  </div>
</details>`.trim();
  }

  if (action.type === 'content-brief') {
    const b = action.brief;
    return `
<details>
  <summary>${ICONS.document} Content brief</summary>
  <div class="details-body">
    <h4>Working title</h4><div class="copy-block">${esc(b.workingTitle)}</div>
    <h4>Target URL</h4><div class="copy-block">${esc(b.suggestedUrl)}</div>
    <h4>Keywords</h4>
    <p><strong>Primary:</strong> ${esc(b.primaryKeyword)}</p>
    ${b.supportingKeywords.length > 0 ? `<p><strong>Supporting:</strong> ${esc(b.supportingKeywords.join(', '))}</p>` : ''}
    <h4>Audience</h4><p>${esc(b.targetAudience)}</p>
    <h4>Outline</h4>
    <ul>${b.outline.map((s) => `<li><strong>${esc(s.heading)}</strong> — ${esc(s.intent)}</li>`).join('')}</ul>
    <p style="color:var(--text-muted)">Target length ~${formatNumber(b.wordCountTarget)} words.</p>
  </div>
</details>`.trim();
  }

  if (action.type === 'internal-link') {
    const l = action.link;
    return `
<details>
  <summary>${ICONS.link} Add this link</summary>
  <div class="details-body">
    <p><strong>From</strong> <code>${esc(l.sourceUrl)}</code></p>
    <p><strong>To</strong> <code>${esc(l.targetUrl)}</code></p>
    <p><strong>Anchor</strong> ${esc(l.anchorText)}</p>
    <p><strong>Placement</strong> ${esc(l.placement)}</p>
  </div>
</details>`.trim();
  }

  if (action.type === 'outreach') {
    const o = action.outreach;
    return `
<details>
  <summary>${ICONS.link} Outreach target</summary>
  <div class="details-body">
    <p><strong>${esc(o.domain)}</strong></p>
    <p>${esc(o.reason)}</p>
    <p><strong>Angle:</strong> ${esc(o.suggestedAngle)}</p>
  </div>
</details>`.trim();
  }

  return `<p class="rationale">${esc(action.note)}</p>`;
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------

function renderTrends(analysis: AnalysisResult, history: readonly Snapshot[]): string {
  const series: TrendSeries[] = [
    {
      name: 'Clicks',
      colorVar: '--accent',
      points: history.map((snapshot) => ({
        label: snapshot.window.current.start.slice(5),
        value: snapshot.totals.clicks,
      })),
    },
    {
      name: 'Impressions',
      colorVar: '--neutral',
      points: history.map((snapshot) => ({
        label: snapshot.window.current.start.slice(5),
        value: snapshot.totals.impressions,
      })),
    },
  ];

  const healthSeries: TrendSeries[] = [
    {
      name: 'Health score',
      colorVar: '--positive',
      points: history.map((snapshot) => ({
        label: snapshot.window.current.start.slice(5),
        value: snapshot.health.score,
      })),
    },
  ];

  const changes = renderChangesCard(analysis);

  return `
<section class="section" id="trends">
  <h2 class="section-title">Trends</h2>
  <div class="grid grid--two">
    <div class="card"><div class="card-body">${renderTrendChart(series, 'Search performance over time')}</div></div>
    <div class="card"><div class="card-body">${renderTrendChart(healthSeries, 'Health score over time')}</div></div>
  </div>
  ${changes}
</section>`.trim();
}

function renderChangesCard(analysis: AnalysisResult): string {
  const { wins, losses, resolvedIssues, overdue } = analysis.changes;
  if (
    wins.length === 0 &&
    losses.length === 0 &&
    resolvedIssues.length === 0 &&
    overdue.length === 0
  ) {
    return '';
  }

  const column = (
    title: string,
    items: readonly { label: string; detail: string }[],
    tone: string,
  ): string => {
    if (items.length === 0) return '';
    return `
<div class="card">
  <div class="card-head"><h2><span class="badge badge--${tone}">${items.length}</span> ${esc(title)}</h2></div>
  <div class="card-body">
    ${items.map((item) => `<div style="margin-bottom:10px"><div style="font-weight:600;font-size:.88rem">${esc(item.label)}</div><div style="color:var(--text-secondary);font-size:.83rem">${esc(item.detail)}</div></div>`).join('')}
  </div>
</div>`.trim();
  };

  return `
<div class="grid grid--two" style="margin-top:16px">
  ${column('Wins', wins, 'improved')}
  ${column('Losses', losses, 'declining')}
  ${column('Resolved', resolvedIssues, 'resolved')}
  ${column('Overdue', overdue, 'overdue')}
</div>`.trim();
}

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------

function renderOpportunitiesSection(analysis: AnalysisResult): string {
  const opportunities = analysis.opportunities;
  if (opportunities.length === 0) {
    return '';
  }

  const rows = opportunities
    .map(
      (opportunity) => `
<tr data-priority="${opportunity.priority.priority}" data-kind="${opportunity.kind}" data-search="${esc(`${opportunity.title} ${opportunity.query ?? ''} ${opportunity.url ?? ''}`.toLowerCase())}">
  <td><span class="badge badge--${opportunity.priority.priority}">${opportunity.priority.priority}</span></td>
  <td class="wrap">${esc(opportunity.query ?? opportunity.title)}</td>
  <td class="mono truncate">${esc(opportunity.url ?? '—')}</td>
  <td class="num">${esc(String(opportunity.evidence.find((e) => e.label === 'Average position')?.value ?? '—'))}</td>
  <td class="num">${esc(String(opportunity.evidence.find((e) => e.label === 'Impressions')?.value ?? '—'))}</td>
  <td class="num">${opportunity.priority.estimatedMonthlyClicks ? `+${formatCompact(opportunity.priority.estimatedMonthlyClicks)}` : '—'}</td>
  <td><span class="badge badge--${opportunity.state}">${opportunity.state}</span></td>
</tr>`,
    )
    .join('');

  return `
<section class="section" id="opportunities">
  <h2 class="section-title">Opportunities</h2>
  <div class="card">
    <div class="card-head">
      <h2>${opportunities.length} opportunities</h2>
      <div class="toolbar" data-filter-scope="opportunities">
        <input class="search" type="search" placeholder="Search keyword or URL…" data-filter-search aria-label="Search opportunities">
        <button class="chip" type="button" data-filter-key="priority" data-filter-value="all" aria-pressed="true">All</button>
        <button class="chip" type="button" data-filter-key="priority" data-filter-value="critical" aria-pressed="false">Critical</button>
        <button class="chip" type="button" data-filter-key="priority" data-filter-value="high" aria-pressed="false">High</button>
        <button class="chip" type="button" data-filter-key="priority" data-filter-value="medium" aria-pressed="false">Medium</button>
      </div>
    </div>
    <div class="table-wrap">
      <table data-filter-table="opportunities">
        <thead><tr>
          <th>Priority</th><th>Keyword</th><th>Page</th>
          <th class="num">Position</th><th class="num">Impressions</th>
          <th class="num">Modeled clicks/mo</th><th>State</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="empty-inline" data-filter-empty="opportunities" hidden style="padding:20px;text-align:center">No opportunities match this filter.</p>
    </div>
  </div>
</section>`.trim();
}

// ---------------------------------------------------------------------------
// Content calendar
// ---------------------------------------------------------------------------

function renderContentSection(analysis: AnalysisResult): string {
  const entries = analysis.calendar.filter((entry) => entry.status !== 'DEPRIORITIZED');
  const stats = calendarStats(analysis.calendar);

  if (analysis.calendar.length === 0) {
    return `
<section class="section" id="content">
  <h2 class="section-title">Content calendar</h2>
  <div class="empty">${ICONS.document}<strong>No content actions yet</strong><p>The calendar populates once Search Console reports enough impressions to identify gaps.</p></div>
</section>`.trim();
  }

  const rows = entries
    .map(
      (entry) => `
<tr data-action="${entry.action}" data-search="${esc(`${entry.topic} ${entry.primaryKeyword}`.toLowerCase())}">
  <td><span class="badge badge--${entry.priority}">${entry.action}</span></td>
  <td class="wrap"><div style="font-weight:600">${esc(entry.topic)}</div><div style="color:var(--text-muted);font-size:.8rem">${esc(entry.primaryKeyword)}</div></td>
  <td class="mono truncate">${entry.existingUrl ? esc(entry.existingUrl) : '<span style="color:var(--text-muted)">new page</span>'}</td>
  <td><span class="badge badge--neutral">${entry.status}</span></td>
  <td class="num">${esc(entry.recommendedDate)}</td>
  <td class="wrap" style="font-size:.82rem;color:var(--text-secondary)">${esc(entry.reason)}</td>
</tr>`,
    )
    .join('');

  const retired = analysis.calendar.filter(
    (entry) => entry.status === 'MONITORING' || entry.status === 'DEPRIORITIZED',
  );

  return `
<section class="section" id="content">
  <h2 class="section-title">Content calendar</h2>
  <div class="card">
    <div class="card-head">
      <h2>Content plan</h2>
      <div class="toolbar" data-filter-scope="calendar">
        <span class="pill">${stats.IDEA + stats.PLANNED} <strong>queued</strong></span>
        <span class="pill">${stats.IN_PROGRESS} <strong>in progress</strong></span>
        <span class="pill">${stats.PUBLISHED + stats.COMPLETED} <strong>shipped</strong></span>
        <input class="search" type="search" placeholder="Search topics…" data-filter-search aria-label="Search content calendar">
      </div>
    </div>
    <div class="table-wrap">
      <table data-filter-table="calendar">
        <thead><tr><th>Action</th><th>Topic</th><th>Page</th><th>Status</th><th class="num">Due</th><th>Why</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="empty-inline" data-filter-empty="calendar" hidden style="padding:20px;text-align:center">No entries match this search.</p>
    </div>
    ${retired.length > 0 ? renderRetired(retired) : ''}
  </div>
</section>`.trim();
}

/**
 * Show what the calendar *removed*.
 *
 * This is the visible proof that the plan reacts to data rather than only
 * accumulating, and it is the section that builds trust fastest.
 */
function renderRetired(entries: readonly CalendarEntry[]): string {
  return `
<details>
  <summary>${ICONS.check} ${entries.length} ${entries.length === 1 ? 'item' : 'items'} removed from the queue</summary>
  <div class="details-body">
    <ul>
      ${take(entries, 10)
        .map(
          (entry) =>
            `<li><strong>${esc(entry.topic)}</strong> — ${esc(entry.history.at(-1)?.reason ?? entry.reason)}</li>`,
        )
        .join('')}
    </ul>
  </div>
</details>`.trim();
}

// ---------------------------------------------------------------------------
// Technical
// ---------------------------------------------------------------------------

function renderTechnicalSection(analysis: AnalysisResult): string {
  const issues = analysis.technicalIssues;

  if (
    !analysis.capabilities.capabilities.some((c) => c.id === 'crawler' && c.status === 'available')
  ) {
    return '';
  }
  if (issues.length === 0) {
    return `
<section class="section" id="technical">
  <h2 class="section-title">Technical SEO</h2>
  <div class="empty">${ICONS.check}<strong>No technical issues detected</strong><p>The crawl found no redirect chains, canonical conflicts, or broken internal links.</p></div>
</section>`.trim();
  }

  const counts = {
    critical: issues.filter((i) => i.severity === 'critical').length,
    high: issues.filter((i) => i.severity === 'high').length,
    medium: issues.filter((i) => i.severity === 'medium').length,
    low: issues.filter((i) => i.severity === 'low').length,
  };

  return `
<section class="section" id="technical">
  <h2 class="section-title">Technical SEO</h2>
  <div class="card">
    <div class="card-head">
      <h2>${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}</h2>
      <div class="toolbar">
        <span class="pill"><span class="badge badge--critical">${counts.critical}</span> critical</span>
        <span class="pill"><span class="badge badge--high">${counts.high}</span> high</span>
        <span class="pill"><span class="badge badge--medium">${counts.medium}</span> medium</span>
        <span class="pill"><span class="badge badge--low">${counts.low}</span> low</span>
      </div>
    </div>
    <div class="card-body" style="padding-top:4px;padding-bottom:4px">
      ${issues.map(renderTechnicalIssue).join('')}
    </div>
  </div>
</section>`.trim();
}

function renderTechnicalIssue(issue: TechnicalIssue): string {
  return `
<details>
  <summary>
    <span class="badge badge--${issue.severity}">${issue.severity}</span>
    <span>${esc(issue.title)}</span>
    <span class="pill" style="margin-left:8px">${formatCompact(issue.trafficAtRisk)} clicks at risk</span>
  </summary>
  <div class="details-body">
    <p>${esc(issue.impact)}</p>
    <h4>Recommended fix</h4>
    <p>${esc(issue.recommendation)}</p>
    <h4>Evidence</h4>
    <ul>${issue.evidence.map((e) => `<li><code>${esc(String(e.label))}</code> — ${esc(String(e.value))}</li>`).join('')}</ul>
    <h4>Acceptance criteria <span style="font-weight:400;color:var(--text-muted)">(ticket ${esc(issue.ticket.id)})</span></h4>
    <ul class="checklist">${issue.ticket.acceptanceCriteria.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
  </div>
</details>`.trim();
}

// ---------------------------------------------------------------------------
// Internal linking
// ---------------------------------------------------------------------------

function renderLinkingSection(analysis: AnalysisResult): string {
  const links = analysis.internalLinks;
  if (links.length === 0) return '';

  const rows = links
    .map(
      (link) => `
<tr data-search="${esc(`${link.sourceUrl} ${link.targetUrl} ${link.anchorText}`.toLowerCase())}">
  <td class="mono truncate">${esc(link.sourceUrl)}</td>
  <td class="mono truncate">${esc(link.targetUrl)}</td>
  <td>${esc(link.anchorText)}</td>
  <td><span class="badge badge--${link.priority}">${link.priority}</span></td>
  <td class="wrap" style="font-size:.82rem;color:var(--text-secondary)">${esc(link.reason)}</td>
</tr>`,
    )
    .join('');

  return `
<section class="section" id="links">
  <h2 class="section-title">Internal linking</h2>
  <div class="card">
    <div class="card-head">
      <h2>${links.length} link opportunities</h2>
      <div class="toolbar" data-filter-scope="links">
        <input class="search" type="search" placeholder="Search URLs or anchors…" data-filter-search aria-label="Search internal links">
      </div>
    </div>
    <div class="table-wrap">
      <table data-filter-table="links">
        <thead><tr><th>From</th><th>To</th><th>Anchor</th><th>Priority</th><th>Why</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="empty-inline" data-filter-empty="links" hidden style="padding:20px;text-align:center">No links match this search.</p>
    </div>
  </div>
</section>`.trim();
}

// ---------------------------------------------------------------------------
// Clusters
// ---------------------------------------------------------------------------

function renderClustersSection(analysis: AnalysisResult): string {
  const clusters = analysis.clusters;
  if (clusters.length === 0) return '';

  return `
<section class="section" id="clusters">
  <h2 class="section-title">Topic clusters</h2>
  <div class="card">
    <div class="card-head">
      <h2>${clusters.length} clusters</h2>
      <span class="card-note">Built from this site's own Search Console queries</span>
    </div>
    <div class="card-body" style="padding-top:4px;padding-bottom:4px">
      ${clusters.map(renderCluster).join('')}
    </div>
  </div>
</section>`.trim();
}

function renderCluster(cluster: AnalysisResult['clusters'][number]): string {
  const gapCount = cluster.gaps.length;
  const cannibalCount = cluster.cannibalization.length;

  return `
<details>
  <summary>
    <span style="font-weight:620">${esc(cluster.pillar)}</span>
    <span class="pill">${formatCompact(cluster.totalImpressions)} impressions</span>
    ${gapCount > 0 ? `<span class="badge badge--medium">${gapCount} ${gapCount === 1 ? 'gap' : 'gaps'}</span>` : ''}
    ${cannibalCount > 0 ? `<span class="badge badge--declining">${cannibalCount} cannibalization</span>` : ''}
  </summary>
  <div class="details-body">
    ${cluster.pillarUrl ? `<p><strong>Hub page:</strong> <code>${esc(cluster.pillarUrl)}</code></p>` : '<p style="color:var(--text-muted)">No clear hub page — consider designating one.</p>'}
    <h4>Spokes</h4>
    <div class="table-wrap"><table>
      <thead><tr><th>Sub-topic</th><th>Page</th><th class="num">Impressions</th><th class="num">Clicks</th><th class="num">Position</th></tr></thead>
      <tbody>${cluster.spokes
        .map(
          (spoke) => `<tr>
            <td>${esc(spoke.topic)}</td>
            <td class="mono truncate">${spoke.url ? esc(spoke.url) : '<span style="color:var(--warning)">no page</span>'}</td>
            <td class="num">${formatCompact(spoke.impressions)}</td>
            <td class="num">${formatCompact(spoke.clicks)}</td>
            <td class="num">${round(spoke.position, 1)}</td>
          </tr>`,
        )
        .join('')}</tbody>
    </table></div>
    ${
      gapCount > 0
        ? `<h4>Content gaps</h4><ul>${cluster.gaps
            .map(
              (gap) =>
                `<li><strong>${esc(gap.topic)}</strong> — ${formatCompact(gap.impressions)} impressions. ${esc(gap.reason)}</li>`,
            )
            .join('')}</ul>`
        : ''
    }
    ${
      cannibalCount > 0
        ? `<h4>Cannibalization</h4><ul>${cluster.cannibalization
            .map(
              (signal) =>
                `<li><strong>"${esc(signal.query)}"</strong> — ${signal.urls.length} competing URLs. ${esc(signal.recommendation)}</li>`,
            )
            .join('')}</ul>`
        : ''
    }
  </div>
</details>`.trim();
}

// ---------------------------------------------------------------------------
// Backlinks
// ---------------------------------------------------------------------------

function renderBacklinksSection(analysis: AnalysisResult): string {
  const backlinks = analysis.backlinks;

  if (!backlinks) {
    return `
<section class="section" id="backlinks">
  <h2 class="section-title">Backlinks</h2>
  <div class="notice">
    <span class="notice-icon">${ICONS.info}</span>
    <div>
      <div class="notice-title">Backlink analysis unavailable</div>
      <div>Connect an approved backlink data provider (Ahrefs, DataForSEO or Semrush) in Composio to enable it. Every other analysis in this dashboard is unaffected.</div>
    </div>
  </div>
</section>`.trim();
  }

  return `
<section class="section" id="backlinks">
  <h2 class="section-title">Backlinks</h2>
  <div class="grid grid--kpi">
    ${kpiCard('Referring domains', backlinks.referringDomains, formatNumber, [])}
    ${kpiCard('Total backlinks', backlinks.totalBacklinks, formatNumber, [])}
    <div class="card kpi"><div class="kpi-label">New domains</div><div class="kpi-value">${backlinks.newDomains.length}</div></div>
    <div class="card kpi"><div class="kpi-label">Lost domains</div><div class="kpi-value">${backlinks.lostDomains.length}</div></div>
  </div>
  ${
    backlinks.brokenBacklinks.length > 0
      ? `<div class="card" style="margin-top:16px"><div class="card-head"><h2>${backlinks.brokenBacklinks.length} broken backlinks</h2><span class="card-note">Authority already earned but currently discarded</span></div>
      <div class="table-wrap"><table><thead><tr><th>Source</th><th>Target</th><th class="num">DR</th></tr></thead><tbody>
      ${take(backlinks.brokenBacklinks, 15)
        .map(
          (r) =>
            `<tr><td class="mono truncate">${esc(r.sourceUrl)}</td><td class="mono truncate">${esc(r.targetUrl)}</td><td class="num">${r.domainRating ?? '—'}</td></tr>`,
        )
        .join('')}
      </tbody></table></div></div>`
      : ''
  }
  ${
    backlinks.suspicious.length > 0
      ? `<div class="card" style="margin-top:16px"><div class="card-head"><h2>Domains worth reviewing</h2><span class="card-note">Flagged on multiple signals — never on authority score alone</span></div>
      <div class="card-body" style="padding-top:4px;padding-bottom:4px">
      ${backlinks.suspicious.map((s) => `<details><summary><span class="badge badge--${s.confidence === 'high' ? 'high' : s.confidence === 'medium' ? 'medium' : 'low'}">${s.confidence}</span> <code>${esc(s.domain)}</code></summary><div class="details-body"><ul>${s.signals.map((sig) => `<li>${esc(sig)}</li>`).join('')}</ul><p>${esc(s.recommendation)}</p></div></details>`).join('')}
      </div></div>`
      : ''
  }
</section>`.trim();
}

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

function renderCapabilitiesSection(analysis: AnalysisResult): string {
  const missing = analysis.capabilities.capabilities.filter((c) => c.status !== 'available');
  if (missing.length === 0) return '';

  return `
<section class="section" id="capabilities">
  <h2 class="section-title">Not covered by this report</h2>
  <div class="card"><div class="card-body">
    ${missing
      .map(
        (capability) => `
      <div class="notice notice--warn" style="margin-bottom:10px">
        <span class="notice-icon">${ICONS.info}</span>
        <div>
          <div class="notice-title">${esc(capabilityLabel(capability.id))}</div>
          <div>${esc(capability.reason ?? 'Not connected.')} ${esc(capability.remediation ?? '')}</div>
        </div>
      </div>`,
      )
      .join('')}
  </div></div>
</section>`.trim();
}

function renderFooter(analysis: AnalysisResult): string {
  const generated = new Date(analysis.generatedAt).toISOString().replace('T', ' ').slice(0, 16);
  const opportunityCount = analysis.opportunities.length;
  const issueCount = analysis.technicalIssues.length;
  const totalFindings = opportunityCount + issueCount + analysis.internalLinks.length;

  return `
<footer class="footer">
  <div>
    Generated ${esc(generated)} UTC · ${totalFindings} findings ·
    Figures labelled <em>modeled</em> are projections from documented formulas; everything else is reported directly by Search Console or GA4.
  </div>
  <div>SEO Consultant</div>
</footer>`.trim();
}

/** Exposed for tests: total impressions represented on the dashboard. */
export function dashboardImpressionTotal(analysis: AnalysisResult): number {
  return sum([analysis.performance.impressions.current]);
}
