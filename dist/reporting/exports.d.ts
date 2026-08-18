/**
 * Export formats.
 *
 * The analysis is only useful if it can leave this tool. Content teams live in
 * spreadsheets, engineers live in issue trackers, and neither wants to read a
 * JSON blob, so the calendar exports as CSV and technical issues export as
 * ready-to-paste tickets.
 */
import type { AnalysisResult, CalendarEntry, DevTicket, TechnicalIssue } from '../core/types.js';
/**
 * Escape one CSV field.
 *
 * The leading-character guard is deliberate: a topic beginning with `=`, `+`,
 * `-` or `@` is executed as a formula when the file is opened in Excel or
 * Sheets. Since these values come from search queries — i.e. from the open
 * internet — prefixing with an apostrophe is a real injection defence, not
 * pedantry.
 */
export declare function csvField(value: unknown): string;
export declare function toCsv(rows: readonly (readonly unknown[])[]): string;
export declare function exportCalendarCsv(entries: readonly CalendarEntry[]): string;
export declare function exportOpportunitiesCsv(analysis: AnalysisResult): string;
/** One ticket as markdown, shaped to paste straight into Jira/Linear/GitHub. */
export declare function renderTicket(ticket: DevTicket, issue?: TechnicalIssue): string;
export declare function exportTickets(analysis: AnalysisResult): string;
export declare function exportBriefs(entries: readonly CalendarEntry[]): string;
//# sourceMappingURL=exports.d.ts.map