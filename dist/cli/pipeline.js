/**
 * The end-to-end run pipeline.
 *
 * One function does the whole loop — collect, analyze, persist, render — so
 * that `/seo-audit`, the scheduled Monday routine, and a manual CLI invocation
 * all execute byte-identical logic. Anything a scheduled run does, an
 * interactive run does too.
 *
 * Persistence order matters and is deliberate: artifacts are written first,
 * then the calendar and ledger, then the snapshot last. If the process dies
 * mid-write, the next run simply recomputes from the previous snapshot rather
 * than inheriting a half-updated history.
 */
import { join } from 'node:path';
import { formatDate } from '../core/dates.js';
import { collectDataset } from '../data/collect.js';
import { detectCapabilities, blockingGaps } from '../integrations/capabilities.js';
import { buildSnapshot, runAnalysis } from '../intelligence/orchestrator.js';
import { renderDashboard } from '../dashboard/render.js';
import { renderWeeklyReport } from '../reporting/weekly-report.js';
import { exportBriefs, exportCalendarCsv, exportOpportunitiesCsv, exportTickets, } from '../reporting/exports.js';
import { SeoError } from '../core/errors.js';
export async function runPipeline(options) {
    const { app, site, mode, window, logger } = options;
    // --- 1. Capabilities -----------------------------------------------------
    const capabilities = options.dataset?.capabilities ??
        (await detectCapabilities({
            site,
            client: app.apiMode ? await app.composio() : undefined,
            logger,
            offline: !app.apiMode,
            backlinkProvider: options.state.settings.backlinkProvider,
        }));
    const gaps = blockingGaps(capabilities);
    if (gaps.length > 0 && !options.dataset) {
        const gap = gaps[0];
        throw new SeoError({
            code: 'NOT_CONNECTED',
            message: `Cannot run the analysis: ${gap?.reason ?? 'a required data source is unavailable'}`,
            cause: 'Search Console is the one source this system cannot work without.',
            remediation: gap?.remediation ?? 'Run /seo-connect to finish setup.',
        });
    }
    // --- 2. Collect ----------------------------------------------------------
    const dataset = options.dataset ??
        (await collectDataset({
            site,
            window,
            capabilities,
            logger,
            searchConsole: await app.searchConsole(),
            analytics: site.ga4?.propertyId ? await app.analytics() : undefined,
            backlinks: options.state.settings.backlinkProvider
                ? await app.backlinks(options.state.settings.backlinkProvider)
                : undefined,
            performance: app.performance(),
            maxCrawlPages: options.state.settings.maxCrawlPages,
            skipCrawl: options.skipCrawl,
            performanceSampleSize: options.performanceSampleSize,
        }));
    // --- 3. Load history -----------------------------------------------------
    const previousSnapshot = await app.store.latestSnapshot(site.id);
    const existingCalendar = await app.store.loadCalendar(site.id);
    const ledger = await app.store.loadLedger(site.id);
    if (mode === 'weekly' && !previousSnapshot) {
        logger.warn('No previous run found, so this week has nothing to compare against. Running as an initial audit instead.');
    }
    // --- 4. Analyze ----------------------------------------------------------
    logger.info('Running analysis…');
    const result = runAnalysis({
        dataset,
        mode: previousSnapshot ? mode : 'initial',
        previousSnapshot,
        existingCalendar,
        ledger,
        minImpressions: options.state.settings.minImpressions,
    });
    // --- 5. Render -----------------------------------------------------------
    const history = await app.store.recentSnapshots(site.id, 12);
    const siteName = site.name || site.url;
    const dashboardHtml = renderDashboard({
        analysis: result.analysis,
        siteName,
        // Include this run so the newest point appears on the trend charts.
        history: [
            ...history,
            buildSnapshot({ dataset, analysis: result.analysis, index: result.index, mode }),
        ],
    });
    const reportMarkdown = renderWeeklyReport({
        analysis: result.analysis,
        siteName,
        detailed: mode === 'initial',
    });
    // --- 6. Persist artifacts ------------------------------------------------
    const stamp = formatDate(new Date(result.analysis.generatedAt));
    const outDir = options.outDir;
    const write = async (filename, contents) => {
        if (outDir) {
            const { writeFile, mkdir } = await import('node:fs/promises');
            await mkdir(outDir, { recursive: true });
            const path = join(outDir, filename);
            await writeFile(path, contents, 'utf8');
            return path;
        }
        return app.store.writeArtifact(site.id, filename, contents);
    };
    const artifacts = {
        dashboard: await write('dashboard.html', dashboardHtml),
        report: await write(`report-${stamp}.md`, reportMarkdown),
        calendarCsv: await write('content-calendar.csv', exportCalendarCsv(result.calendar)),
        opportunitiesCsv: await write('opportunities.csv', exportOpportunitiesCsv(result.analysis)),
        tickets: await write('developer-tickets.md', exportTickets(result.analysis)),
        briefs: await write('content-briefs.md', exportBriefs(result.calendar)),
        analysisJson: await write('analysis.json', `${JSON.stringify(result.analysis, null, 2)}\n`),
    };
    // --- 7. Persist state ----------------------------------------------------
    await app.store.saveCalendar(site.id, result.calendar);
    await app.store.saveLedger(site.id, result.ledger);
    await app.store.saveSnapshot(buildSnapshot({ dataset, analysis: result.analysis, index: result.index, mode }));
    await app.flush();
    return { analysis: result.analysis, artifacts, capabilities };
}
//# sourceMappingURL=pipeline.js.map