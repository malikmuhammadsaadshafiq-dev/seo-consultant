/**
 * Public API surface.
 *
 * Exported so the analysis engine can be embedded in other tools (an agency
 * dashboard, a CI check, a different host) without going through the CLI.
 */
export * from './core/types.js';
export { SeoError, errors, isSeoError } from './core/errors.js';
export { loadConfig, resolveHome, redact } from './core/config.js';
export { createLogger, silentLogger } from './core/logger.js';
export * from './core/dates.js';
export * from './core/urls.js';
export { buildInsightIndex, classifyIntent, expectedCtr, estimateClickGain, } from './data/insights.js';
export { collectDataset, ingestRawFiles } from './data/collect.js';
export { ComposioClient } from './integrations/composio.js';
export { SearchConsoleProvider, normalizeSearchAnalytics, buildSearchDataset, } from './integrations/search-console.js';
export { AnalyticsProvider, normalizeRunReport, buildAnalyticsDataset, } from './integrations/analytics.js';
export { SiteCrawler, parseHtml, parseRobots, isAllowedByRobots } from './integrations/crawler.js';
export { detectCapabilities, has, blockingGaps } from './integrations/capabilities.js';
export { assessPriority, comparePriority, FACTOR_WEIGHTS } from './scoring/prioritization.js';
export { computeHealthScore, CATEGORY_WEIGHTS } from './scoring/health.js';
export { runAnalysis, buildSnapshot, selectTopPriorities } from './intelligence/orchestrator.js';
export { findPageTwoOpportunities, findCtrGaps } from './intelligence/page-two.js';
export { buildClusters, findCannibalization } from './intelligence/clusters.js';
export { reconcileCalendar, activeEntries, calendarStats } from './intelligence/calendar.js';
export { auditTechnical } from './intelligence/technical.js';
export { findInternalLinkOpportunities } from './intelligence/internal-links.js';
export { analyzeBacklinks } from './intelligence/backlinks.js';
export { renderWeeklyReport } from './reporting/weekly-report.js';
export { exportCalendarCsv, exportTickets, exportBriefs } from './reporting/exports.js';
export { renderDashboard } from './dashboard/render.js';
export { StateStore } from './state/store.js';
export * from './state/history.js';
export { createApp } from './app.js';
/** Realistic synthetic data for development and testing. No real customer data. */
export * from './examples/fixture.js';
//# sourceMappingURL=index.d.ts.map