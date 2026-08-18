/**
 * Skill 7 - The weekly SEO consultant report.
 *
 * Answers one question: what happened last week, and what should we do next?
 *
 * Editorial rules encoded here:
 *   - The top three priorities come first. A busy reader who stops after the
 *     first screen should still have got the most valuable part.
 *   - Every recommendation carries its evidence inline. No claim appears
 *     without the number behind it.
 *   - Modeled figures are labelled as modeled. Observed figures are not
 *     hedged. The reader must always be able to tell which is which.
 *   - Sections with nothing to report are omitted rather than padded.
 */
import { formatRangeLabel } from '../core/dates.js';
import { formatCompact, formatCurrency, formatNumber, formatPercent, formatSigned, round, take, } from '../core/util.js';
import { capabilityLabel } from '../integrations/capabilities.js';
import { activeEntries, calendarStats } from '../intelligence/calendar.js';
export function renderWeeklyReport(options) {
    const { analysis } = options;
    const sections = [];
    sections.push(renderHeader(options));
    sections.push(renderTopPriorities(analysis));
    sections.push(renderPerformance(analysis));
    const wins = renderChangeSection('Wins', analysis.changes.wins, 'Nothing improved materially this period.');
    if (wins)
        sections.push(wins);
    const losses = renderChangeSection('Losses', analysis.changes.losses, '');
    if (losses)
        sections.push(losses);
    const opportunities = renderNewOpportunities(analysis);
    if (opportunities)
        sections.push(opportunities);
    const resolved = renderResolved(analysis);
    if (resolved)
        sections.push(resolved);
    const overdue = renderOverdue(analysis);
    if (overdue)
        sections.push(overdue);
    sections.push(renderContentChanges(analysis));
    const technical = renderTechnical(analysis);
    if (technical)
        sections.push(technical);
    const links = renderInternalLinks(analysis);
    if (links)
        sections.push(links);
    const backlinks = renderBacklinks(analysis);
    if (backlinks)
        sections.push(backlinks);
    sections.push(renderHealthBreakdown(analysis));
    const gaps = renderCapabilityGaps(analysis);
    if (gaps)
        sections.push(gaps);
    if (options.detailed)
        sections.push(renderAppendix(analysis));
    sections.push(renderFooter(analysis));
    return sections.filter(Boolean).join('\n\n');
}
// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
function renderHeader(options) {
    const { analysis, siteName } = options;
    const { health } = analysis;
    const period = formatRangeLabel(analysis.window.current);
    const modeLabel = analysis.mode === 'initial' ? 'Initial SEO Audit' : 'Weekly SEO Report';
    const trend = health.delta === null ? 'first measurement' : `${formatSigned(health.delta)} vs previous run`;
    return [
        `# ${modeLabel} — ${siteName}`,
        '',
        `**Period:** ${period}  `,
        `**Compared against:** ${formatRangeLabel(analysis.window.previous)}  `,
        `**SEO Health:** ${round(health.score, 0)}/100 (${health.grade}, ${trend})`,
    ].join('\n');
}
/**
 * The three actions worth doing this week.
 *
 * Kept to exactly three. A list of ten priorities is a list of zero
 * priorities, and the ranking already knows which three matter most.
 */
function renderTopPriorities(analysis) {
    if (analysis.topPriorities.length === 0) {
        return ['## Top priorities', '', 'No actionable opportunities were found in this period.'].join('\n');
    }
    const lines = ['## Top priorities', ''];
    analysis.topPriorities.forEach((opportunity, index) => {
        lines.push(`### ${index + 1}. ${opportunity.title}`);
        lines.push('');
        lines.push(opportunity.summary);
        lines.push('');
        lines.push(`**Priority:** ${opportunity.priority.priority.toUpperCase()} · **Effort:** ${opportunity.priority.effort}`);
        lines.push('');
        lines.push('**Evidence**');
        lines.push('');
        lines.push(renderEvidenceList(opportunity.evidence));
        lines.push('');
        lines.push(`**Why this ranks here:** ${opportunity.priority.rationale}`);
        lines.push('');
        lines.push(renderAction(opportunity));
        lines.push('');
    });
    return lines.join('\n').trimEnd();
}
function renderPerformance(analysis) {
    const performance = analysis.performance;
    const currency = performance.currency ?? 'USD';
    const rows = [
        '| Metric | Current | Previous | Change |',
        '| --- | ---: | ---: | ---: |',
        metricRow('Organic clicks', performance.clicks, formatNumber),
        metricRow('Impressions', performance.impressions, formatNumber),
        metricRow('CTR', performance.ctr, (value) => formatPercent(value)),
        metricRow('Average position', performance.position, (value) => round(value, 1).toString(), true),
    ];
    if (performance.sessions)
        rows.push(metricRow('Organic sessions', performance.sessions, formatNumber));
    if (performance.engagementRate) {
        rows.push(metricRow('Engagement rate', performance.engagementRate, (value) => formatPercent(value, 1)));
    }
    if (performance.conversions) {
        rows.push(metricRow('Conversions', performance.conversions, (value) => formatNumber(round(value, 0))));
    }
    if (performance.revenue) {
        rows.push(metricRow('Revenue', performance.revenue, (value) => formatCurrency(value, currency)));
    }
    return ['## Performance', '', ...rows].join('\n');
}
/**
 * Render one metric row.
 *
 * `lowerIsBetter` exists for average position, where a decrease is an
 * improvement. Getting this wrong is the classic SEO reporting bug that shows
 * a green arrow next to a ranking collapse.
 */
function metricRow(label, metric, format, lowerIsBetter = false) {
    const current = format(metric.current);
    const previous = metric.previous === null ? '—' : format(metric.previous);
    let change = '—';
    if (metric.delta !== null && metric.deltaPct !== null) {
        const improved = lowerIsBetter ? metric.delta < 0 : metric.delta > 0;
        const marker = metric.delta === 0 ? '·' : improved ? '▲' : '▼';
        change = `${marker} ${formatSigned(metric.deltaPct)}%`;
    }
    else if (metric.delta !== null) {
        change = formatSigned(metric.delta);
    }
    return `| ${label} | ${current} | ${previous} | ${change} |`;
}
function renderChangeSection(title, items, emptyMessage) {
    if (items.length === 0) {
        return emptyMessage ? [`## ${title}`, '', emptyMessage].join('\n') : '';
    }
    const lines = [`## ${title}`, ''];
    for (const item of items) {
        lines.push(`- **${item.label}** — ${item.detail}`);
    }
    return lines.join('\n');
}
function renderNewOpportunities(analysis) {
    const items = take(analysis.changes.newOpportunities, 5);
    if (items.length === 0)
        return '';
    const lines = ['## New opportunities', ''];
    for (const opportunity of items) {
        lines.push(`- **${opportunity.title}** — ${opportunity.summary}`);
    }
    return lines.join('\n');
}
function renderResolved(analysis) {
    if (analysis.changes.resolvedIssues.length === 0)
        return '';
    const lines = ['## Resolved since last run', ''];
    for (const item of analysis.changes.resolvedIssues) {
        lines.push(`- ${item.label} — ${item.detail}`);
    }
    return lines.join('\n');
}
function renderOverdue(analysis) {
    if (analysis.changes.overdue.length === 0)
        return '';
    const lines = [
        '## Overdue',
        '',
        'These were flagged in earlier runs and are still open past the window their priority allows.',
        '',
    ];
    for (const item of analysis.changes.overdue) {
        lines.push(`- **${item.label}** — ${item.detail}`);
    }
    return lines.join('\n');
}
function renderContentChanges(analysis) {
    const stats = calendarStats(analysis.calendar);
    const active = activeEntries(analysis.calendar, 8);
    const lines = ['## Content plan', ''];
    lines.push(`${stats.IDEA + stats.PLANNED} queued · ${stats.IN_PROGRESS} in progress · ${stats.PUBLISHED + stats.COMPLETED} shipped · ${stats.MONITORING} monitoring · ${stats.DEPRIORITIZED} deprioritized`);
    lines.push('');
    if (active.length === 0) {
        lines.push('No content actions are queued.');
        return lines.join('\n');
    }
    lines.push('| Action | Topic | Primary keyword | Priority | Due | Why |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const entry of active) {
        lines.push(`| ${entry.action} | ${escapePipes(entry.topic)} | ${escapePipes(entry.primaryKeyword)} | ${entry.priority} | ${entry.recommendedDate} | ${escapePipes(truncateReason(entry))} |`);
    }
    // Surface calendar items the system retired this week, with the reason -
    // this is the visible proof that the calendar evolves rather than accretes.
    const retired = analysis.calendar.filter((entry) => entry.status === 'MONITORING' &&
        entry.history.at(-1)?.change === 'status' &&
        entry.history.at(-1)?.to === 'MONITORING');
    if (retired.length > 0) {
        lines.push('');
        lines.push('**Removed from the queue this run**');
        lines.push('');
        for (const entry of take(retired, 5)) {
            lines.push(`- ${entry.topic} — ${entry.history.at(-1)?.reason ?? 'No longer required.'}`);
        }
    }
    return lines.join('\n');
}
function renderTechnical(analysis) {
    const issues = analysis.technicalIssues.filter((issue) => issue.severity === 'critical' || issue.severity === 'high');
    if (analysis.technicalIssues.length === 0)
        return '';
    const lines = ['## Technical SEO', ''];
    const counts = {
        critical: analysis.technicalIssues.filter((issue) => issue.severity === 'critical').length,
        high: analysis.technicalIssues.filter((issue) => issue.severity === 'high').length,
        medium: analysis.technicalIssues.filter((issue) => issue.severity === 'medium').length,
        low: analysis.technicalIssues.filter((issue) => issue.severity === 'low').length,
    };
    lines.push(`${counts.critical} critical · ${counts.high} high · ${counts.medium} medium · ${counts.low} low`);
    lines.push('');
    if (issues.length === 0) {
        lines.push('No critical or high-severity issues. Lower-severity items are listed in the dashboard.');
        return lines.join('\n');
    }
    for (const issue of take(issues, 5)) {
        lines.push(`### ${issue.title}`);
        lines.push('');
        lines.push(`**Severity:** ${issue.severity} · **Clicks at risk:** ${formatCompact(issue.trafficAtRisk)} · **Ticket:** \`${issue.ticket.id}\``);
        lines.push('');
        lines.push(issue.impact);
        lines.push('');
        lines.push(`**Fix:** ${issue.recommendation}`);
        lines.push('');
        lines.push(`**Affected:** ${issue.affectedUrls.length} ${issue.affectedUrls.length === 1 ? 'URL' : 'URLs'} — ${take(issue.affectedUrls, 3)
            .map((url) => `\`${url}\``)
            .join(', ')}${issue.affectedUrls.length > 3 ? ` and ${issue.affectedUrls.length - 3} more` : ''}`);
        lines.push('');
    }
    return lines.join('\n').trimEnd();
}
function renderInternalLinks(analysis) {
    const links = take(analysis.internalLinks, 6);
    if (links.length === 0)
        return '';
    const lines = [
        '## Internal linking',
        '',
        '| From | To | Anchor | Why |',
        '| --- | --- | --- | --- |',
    ];
    for (const link of links) {
        lines.push(`| \`${link.sourceUrl}\` | \`${link.targetUrl}\` | ${escapePipes(link.anchorText)} | ${escapePipes(link.reason)} |`);
    }
    return lines.join('\n');
}
function renderBacklinks(analysis) {
    const backlinks = analysis.backlinks;
    if (!backlinks)
        return '';
    const lines = ['## Backlinks', ''];
    lines.push(`**Provider:** ${backlinks.provider}`);
    lines.push('');
    lines.push('| Metric | Current | Previous | Change |');
    lines.push('| --- | ---: | ---: | ---: |');
    lines.push(metricRow('Referring domains', backlinks.referringDomains, formatNumber));
    lines.push(metricRow('Total backlinks', backlinks.totalBacklinks, formatNumber));
    if (backlinks.brokenBacklinks.length > 0) {
        lines.push('');
        lines.push(`**${backlinks.brokenBacklinks.length} broken backlinks** point at URLs that no longer resolve. Redirecting these recovers authority that already exists.`);
    }
    if (backlinks.suspicious.length > 0) {
        lines.push('');
        lines.push('**Domains worth reviewing**');
        lines.push('');
        for (const link of take(backlinks.suspicious, 5)) {
            lines.push(`- \`${link.domain}\` (${link.confidence} confidence) — ${link.signals.join('; ')}. ${link.recommendation}`);
        }
    }
    return lines.join('\n');
}
function renderHealthBreakdown(analysis) {
    const lines = ['## How the health score was calculated', ''];
    lines.push('| Category | Score | Weight | Change | Basis |');
    lines.push('| --- | ---: | ---: | ---: | --- |');
    for (const category of analysis.health.categories) {
        if (!category.measured) {
            lines.push(`| ${category.label} | — | — | — | ${escapePipes(category.explanation)} |`);
            continue;
        }
        const change = category.previousScore === null
            ? '—'
            : formatSigned(round(category.score - category.previousScore, 1));
        lines.push(`| ${category.label} | ${round(category.score, 0)} | ${round(category.weight * 100, 0)}% | ${change} | ${escapePipes(category.explanation)} |`);
    }
    lines.push('');
    lines.push(`_${analysis.health.methodology}_`);
    return lines.join('\n');
}
function renderCapabilityGaps(analysis) {
    const missing = analysis.capabilities.capabilities.filter((capability) => capability.status !== 'available');
    if (missing.length === 0)
        return '';
    const lines = ['## Not covered by this report', ''];
    for (const capability of missing) {
        lines.push(`- **${capabilityLabel(capability.id)}** — ${capability.reason ?? 'not connected'} ${capability.remediation ?? ''}`.trim());
    }
    return lines.join('\n');
}
function renderAppendix(analysis) {
    const lines = ['## Appendix — all opportunities', ''];
    lines.push('| Priority | Score | Type | Title | Modeled monthly clicks |');
    lines.push('| --- | ---: | --- | --- | ---: |');
    for (const opportunity of analysis.opportunities) {
        lines.push(`| ${opportunity.priority.priority} | ${round(opportunity.priority.score, 0)} | ${opportunity.kind} | ${escapePipes(opportunity.title)} | ${opportunity.priority.estimatedMonthlyClicks ? `+${formatCompact(opportunity.priority.estimatedMonthlyClicks)}` : '—'} |`);
    }
    return lines.join('\n');
}
function renderFooter(analysis) {
    return [
        '---',
        '',
        `_Generated ${new Date(analysis.generatedAt).toISOString().replace('T', ' ').slice(0, 16)} UTC by [SEO Consultant](https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant)._`,
        '',
        '_Figures marked **modeled** are projections from documented formulas, not measurements. Everything else is reported directly by Search Console or GA4._',
    ].join('\n');
}
// ---------------------------------------------------------------------------
// Shared rendering
// ---------------------------------------------------------------------------
export function renderEvidenceList(evidence) {
    return evidence
        .map((item) => {
        const marker = item.confidence === 'modeled' || item.confidence === 'inferred' ? ' _(modeled)_' : '';
        return `- ${item.label}: **${item.value}**${marker}${item.comparison ? ` (${item.comparison})` : ''}`;
    })
        .join('\n');
}
/** Render the shippable deliverable attached to an opportunity. */
export function renderAction(opportunity) {
    const action = opportunity.action;
    switch (action.type) {
        case 'page-optimization': {
            const optimization = action.optimization;
            const lines = ['**Ship this**', ''];
            lines.push(`- **URL:** \`${optimization.url}\``);
            if (optimization.currentTitle)
                lines.push(`- **Current title:** ${optimization.currentTitle}`);
            lines.push(`- **New title:** ${optimization.suggestedTitle}`);
            lines.push(`- **New H1:** ${optimization.suggestedH1}`);
            lines.push(`- **New meta description:** ${optimization.suggestedMetaDescription}`);
            if (optimization.headingsToAdd.length > 0) {
                lines.push(`- **Sections to add:** ${optimization.headingsToAdd.join(' · ')}`);
            }
            if (optimization.contentGaps.length > 0) {
                lines.push('- **Content gaps to close:**');
                for (const gap of optimization.contentGaps)
                    lines.push(`  - ${gap}`);
            }
            if (optimization.internalLinksToAdd.length > 0) {
                lines.push('- **Internal links to add:**');
                for (const link of optimization.internalLinksToAdd) {
                    lines.push(`  - \`${link.targetUrl}\` with anchor "${link.anchorText}" — ${link.reason}`);
                }
            }
            if (optimization.ctaRecommendation)
                lines.push(`- **CTA:** ${optimization.ctaRecommendation}`);
            return lines.join('\n');
        }
        case 'content-brief': {
            const brief = action.brief;
            const lines = ['**Content brief**', ''];
            lines.push(`- **Working title:** ${brief.workingTitle}`);
            lines.push(`- **URL:** \`${brief.suggestedUrl}\``);
            lines.push(`- **Primary keyword:** ${brief.primaryKeyword}`);
            if (brief.supportingKeywords.length > 0) {
                lines.push(`- **Supporting keywords:** ${brief.supportingKeywords.join(', ')}`);
            }
            lines.push(`- **Intent:** ${brief.intent} · **Target length:** ~${formatNumber(brief.wordCountTarget)} words`);
            lines.push(`- **Audience:** ${brief.targetAudience}`);
            lines.push('- **Outline:**');
            for (const section of brief.outline) {
                lines.push(`  - **${section.heading}** — ${section.intent}`);
            }
            return lines.join('\n');
        }
        case 'dev-ticket': {
            const ticket = action.ticket;
            return [
                `**Developer ticket \`${ticket.id}\`**`,
                '',
                `- **Problem:** ${ticket.problem}`,
                `- **Expected:** ${ticket.expectedBehavior}`,
                `- **Effort:** ${ticket.estimatedEffort}`,
                '- **Acceptance criteria:**',
                ...ticket.acceptanceCriteria.map((criterion) => `  - [ ] ${criterion}`),
            ].join('\n');
        }
        case 'internal-link': {
            const link = action.link;
            return [
                '**Add this link**',
                '',
                `- **From:** \`${link.sourceUrl}\``,
                `- **To:** \`${link.targetUrl}\``,
                `- **Anchor:** ${link.anchorText}`,
                `- **Placement:** ${link.placement}`,
            ].join('\n');
        }
        case 'outreach': {
            const outreach = action.outreach;
            return [
                '**Outreach**',
                '',
                `- **Domain:** ${outreach.domain}`,
                `- **Why:** ${outreach.reason}`,
                `- **Angle:** ${outreach.suggestedAngle}`,
            ].join('\n');
        }
        case 'monitor':
            return `**Monitor:** ${action.note}`;
    }
}
function truncateReason(entry) {
    const reason = entry.reason;
    return reason.length > 120 ? `${reason.slice(0, 117)}…` : reason;
}
function escapePipes(value) {
    return value.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
//# sourceMappingURL=weekly-report.js.map