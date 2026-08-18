/**
 * Date handling for SEO reporting periods.
 *
 * Two things make this less trivial than it looks:
 *
 * 1. Search Console data lags. Querying "yesterday" reliably returns partial or
 *    empty rows, which would read as a catastrophic traffic drop. Every window
 *    this module produces is offset by `GSC_LAG_DAYS`.
 * 2. Week boundaries must be stable. A Monday run compares Mon-Sun against the
 *    Mon-Sun before it, so week-over-week numbers are never contaminated by
 *    weekday/weekend mix.
 */
import type { ComparisonWindow, DateRange } from './types.js';
/**
 * Days of Search Console latency to skip.
 *
 * Google finalizes most data within ~2 days; 3 is the safe floor used by
 * every serious reporting tool.
 */
export declare const GSC_LAG_DAYS = 3;
/** Parses `YYYY-MM-DD` as UTC midnight. Never use `new Date(str)` directly. */
export declare function parseDate(value: string): Date;
export declare function formatDate(date: Date): string;
export declare function addDays(date: Date | string, days: number): Date;
/** Inclusive day count: 2024-01-01..2024-01-07 is 7 days. */
export declare function daysBetween(start: string, end: string): number;
export declare function rangeLength(range: DateRange): number;
/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export declare function isoWeekday(date: Date): number;
/**
 * `today` in the given IANA timezone, as a UTC-midnight Date.
 *
 * A run triggered at 08:00 Asia/Karachi is still "yesterday" in UTC; using the
 * raw UTC date there would silently shift every reporting window by a day.
 */
export declare function todayInTimezone(timezone: string, now?: Date): Date;
/** The most recent date Search Console can be expected to have finalized. */
export declare function latestAvailableDate(timezone: string, now?: Date): Date;
/** The Monday on or before `date`. */
export declare function startOfIsoWeek(date: Date): Date;
export declare function makeRange(start: Date, end: Date): DateRange;
/**
 * The last complete Monday-Sunday week, compared against the week before it.
 *
 * This is the window a Monday-morning report should use. If lag means the most
 * recent complete week is not yet fully available, it steps back one more week
 * rather than reporting a half-populated period as a decline.
 */
export declare function lastCompleteWeek(timezone: string, now?: Date): ComparisonWindow;
/** A trailing N-day window compared against the immediately preceding N days. */
export declare function trailingWindow(days: number, timezone: string, now?: Date): ComparisonWindow;
/**
 * The deep window used by an initial audit: 90 days against the 90 before it.
 *
 * Long enough to expose seasonality and decay, short enough that Search
 * Console's 16-month retention always covers both halves.
 */
export declare function initialAuditWindow(timezone: string, now?: Date): ComparisonWindow;
/** Explicit range with a same-length immediately-preceding comparison period. */
export declare function explicitWindow(start: string, end: string): ComparisonWindow;
/** `Mar 3 – Mar 9, 2025` style label for report headers. */
export declare function formatRangeLabel(range: DateRange): string;
/** Next occurrence of `weekday` (1=Mon) at or after `from`, exclusive of today. */
export declare function nextWeekday(weekday: number, from: Date): Date;
export declare function nowIso(): string;
//# sourceMappingURL=dates.d.ts.map