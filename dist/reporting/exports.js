/**
 * Export formats.
 *
 * The analysis is only useful if it can leave this tool. Content teams live in
 * spreadsheets, engineers live in issue trackers, and neither wants to read a
 * JSON blob, so the calendar exports as CSV and technical issues export as
 * ready-to-paste tickets.
 */
import { formatCompact, round } from '../core/util.js';
// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
/**
 * Escape one CSV field.
 *
 * The leading-character guard is deliberate: a topic beginning with `=`, `+`,
 * `-` or `@` is executed as a formula when the file is opened in Excel or
 * Sheets. Since these values come from search queries — i.e. from the open
 * internet — prefixing with an apostrophe is a real injection defence, not
 * pedantry.
 */
export function csvField(value) {
    const text = value === null || value === undefined ? '' : String(value);
    const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}
export function toCsv(rows) {
    return rows.map((row) => row.map(csvField).join(',')).join('\r\n');
}
export function exportCalendarCsv(entries) {
    const header = [
        'ID',
        'Status',
        'Action',
        'Priority',
        'Priority score',
        'Topic',
        'Primary keyword',
        'Supporting keywords',
        'Intent',
        'Existing URL',
        'Suggested title',
        'Target audience',
        'Recommended date',
        'Commercial target',
        'Internal link targets',
        'Reason',
        'Created',
        'Updated',
        'Baseline impressions',
        'Baseline clicks',
        'Baseline position',
        'Clicks since baseline',
        'Position change',
    ];
    const rows = entries.map((entry) => [
        entry.id,
        entry.status,
        entry.action,
        entry.priority,
        round(entry.priorityScore, 1),
        entry.topic,
        entry.primaryKeyword,
        entry.supportingKeywords.join('; '),
        entry.intent,
        entry.existingUrl ?? '',
        entry.suggestedTitle,
        entry.targetAudience,
        entry.recommendedDate,
        entry.commercialTarget ?? '',
        entry.internalLinkTargets.join('; '),
        entry.reason,
        entry.createdAt.slice(0, 10),
        entry.updatedAt.slice(0, 10),
        entry.baseline?.impressions ?? '',
        entry.baseline?.clicks ?? '',
        entry.baseline?.position ?? '',
        entry.performanceAfter?.clicksDelta ?? '',
        entry.performanceAfter?.positionDelta ?? '',
    ]);
    return toCsv([header, ...rows]);
}
export function exportOpportunitiesCsv(analysis) {
    const header = [
        'ID',
        'Kind',
        'Priority',
        'Score',
        'State',
        'Query',
        'URL',
        'Title',
        'Modeled monthly clicks',
        'Modeled monthly revenue',
        'Effort',
        'Rationale',
    ];
    const rows = analysis.opportunities.map((opportunity) => [
        opportunity.id,
        opportunity.kind,
        opportunity.priority.priority,
        round(opportunity.priority.score, 1),
        opportunity.state,
        opportunity.query ?? '',
        opportunity.url ?? '',
        opportunity.title,
        opportunity.priority.estimatedMonthlyClicks ?? '',
        opportunity.priority.estimatedMonthlyRevenue ?? '',
        opportunity.priority.effort,
        opportunity.priority.rationale,
    ]);
    return toCsv([header, ...rows]);
}
// ---------------------------------------------------------------------------
// Developer tickets
// ---------------------------------------------------------------------------
/** One ticket as markdown, shaped to paste straight into Jira/Linear/GitHub. */
export function renderTicket(ticket, issue) {
    const lines = [
        `## ${ticket.title}`,
        '',
        `**Ticket:** \`${ticket.id}\`  `,
        `**Severity:** ${ticket.severity}  `,
        `**Estimated effort:** ${ticket.estimatedEffort}  `,
        `**Affected URLs:** ${ticket.affectedUrls.length}`,
        '',
        '### Problem',
        '',
        ticket.problem,
        '',
        '### Expected behaviour',
        '',
        ticket.expectedBehavior,
        '',
    ];
    if (issue) {
        lines.push('### Why this matters', '', issue.impact, '');
        if (issue.trafficAtRisk > 0) {
            lines.push(`${formatCompact(issue.trafficAtRisk)} organic clicks in the reporting period flow through the affected URLs.`, '');
        }
    }
    if (ticket.evidence.length > 0) {
        lines.push('### Evidence', '');
        for (const item of ticket.evidence) {
            lines.push(`- \`${item.label}\` — ${item.value}`);
        }
        lines.push('');
    }
    lines.push('### Acceptance criteria', '');
    for (const criterion of ticket.acceptanceCriteria) {
        lines.push(`- [ ] ${criterion}`);
    }
    lines.push('');
    lines.push('### Affected URLs', '');
    for (const url of ticket.affectedUrls.slice(0, 30)) {
        lines.push(`- \`${url}\``);
    }
    if (ticket.affectedUrls.length > 30) {
        lines.push(`- …and ${ticket.affectedUrls.length - 30} more`);
    }
    return lines.join('\n');
}
export function exportTickets(analysis) {
    if (analysis.technicalIssues.length === 0) {
        return '# Developer tickets\n\nNo technical issues were detected in this run.\n';
    }
    const sections = analysis.technicalIssues.map((issue) => renderTicket(issue.ticket, issue));
    return [
        '# Developer tickets',
        '',
        `Generated from the SEO audit of ${analysis.siteUrl} on ${analysis.generatedAt.slice(0, 10)}.`,
        `${analysis.technicalIssues.length} ${analysis.technicalIssues.length === 1 ? 'issue' : 'issues'}, ordered by traffic at risk.`,
        '',
        '---',
        '',
        sections.join('\n\n---\n\n'),
        '',
    ].join('\n');
}
// ---------------------------------------------------------------------------
// Content briefs
// ---------------------------------------------------------------------------
export function exportBriefs(entries) {
    const withBriefs = entries.filter((entry) => entry.brief !== undefined);
    if (withBriefs.length === 0) {
        return '# Content briefs\n\nNo content briefs have been generated yet.\n';
    }
    const sections = withBriefs.map((entry) => {
        const brief = entry.brief;
        if (!brief)
            return '';
        const lines = [
            `## ${brief.workingTitle}`,
            '',
            `**Action:** ${entry.action}  `,
            `**Priority:** ${entry.priority}  `,
            `**Recommended date:** ${entry.recommendedDate}  `,
            `**Suggested URL:** \`${brief.suggestedUrl}\`  `,
            `**Target length:** ~${brief.wordCountTarget} words`,
            '',
            `**Primary keyword:** ${brief.primaryKeyword}`,
            '',
        ];
        if (brief.supportingKeywords.length > 0) {
            lines.push(`**Supporting keywords:** ${brief.supportingKeywords.join(', ')}`, '');
        }
        lines.push(`**Audience:** ${brief.targetAudience}`, '');
        lines.push(`**Why now:** ${entry.reason}`, '');
        lines.push('### Outline', '');
        for (const section of brief.outline) {
            lines.push(`#### ${section.heading}`, '', `_${section.intent}_`, '');
            for (const point of section.talkingPoints)
                lines.push(`- ${point}`);
            lines.push('');
        }
        if (brief.internalLinkTargets.length > 0) {
            lines.push('### Internal links to include', '');
            for (const target of brief.internalLinkTargets)
                lines.push(`- \`${target}\``);
            lines.push('');
        }
        return lines.join('\n');
    });
    return ['# Content briefs', '', sections.join('\n---\n\n'), ''].join('\n');
}
//# sourceMappingURL=exports.js.map