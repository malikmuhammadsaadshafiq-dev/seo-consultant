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
export const GSC_LAG_DAYS = 3;

const MS_PER_DAY = 86_400_000;

/** Parses `YYYY-MM-DD` as UTC midnight. Never use `new Date(str)` directly. */
export function parseDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid date "${value}". Expected YYYY-MM-DD.`);
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date "${value}".`);
  return date;
}

export function formatDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date | string, days: number): Date {
  const base = typeof date === 'string' ? parseDate(date) : date;
  return new Date(base.getTime() + days * MS_PER_DAY);
}

/** Inclusive day count: 2024-01-01..2024-01-07 is 7 days. */
export function daysBetween(start: string, end: string): number {
  return Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / MS_PER_DAY) + 1;
}

export function rangeLength(range: DateRange): number {
  return daysBetween(range.start, range.end);
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: Date): number {
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * `today` in the given IANA timezone, as a UTC-midnight Date.
 *
 * A run triggered at 08:00 Asia/Karachi is still "yesterday" in UTC; using the
 * raw UTC date there would silently shift every reporting window by a day.
 */
export function todayInTimezone(timezone: string, now: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    return parseDate(parts);
  } catch {
    return parseDate(formatDate(now));
  }
}

/** The most recent date Search Console can be expected to have finalized. */
export function latestAvailableDate(timezone: string, now: Date = new Date()): Date {
  return addDays(todayInTimezone(timezone, now), -GSC_LAG_DAYS);
}

/** The Monday on or before `date`. */
export function startOfIsoWeek(date: Date): Date {
  return addDays(date, -(isoWeekday(date) - 1));
}

export function makeRange(start: Date, end: Date): DateRange {
  return { start: formatDate(start), end: formatDate(end) };
}

/**
 * The last complete Monday-Sunday week, compared against the week before it.
 *
 * This is the window a Monday-morning report should use. If lag means the most
 * recent complete week is not yet fully available, it steps back one more week
 * rather than reporting a half-populated period as a decline.
 */
export function lastCompleteWeek(timezone: string, now: Date = new Date()): ComparisonWindow {
  const available = latestAvailableDate(timezone, now);
  let weekStart = addDays(startOfIsoWeek(available), -7);
  // Step back if the week we picked is not fully covered by available data.
  if (addDays(weekStart, 6).getTime() > available.getTime()) {
    weekStart = addDays(weekStart, -7);
  }
  const current = makeRange(weekStart, addDays(weekStart, 6));
  const previous = makeRange(addDays(weekStart, -7), addDays(weekStart, -1));
  return { current, previous, label: 'last complete week vs the week before' };
}

/** A trailing N-day window compared against the immediately preceding N days. */
export function trailingWindow(
  days: number,
  timezone: string,
  now: Date = new Date(),
): ComparisonWindow {
  const end = latestAvailableDate(timezone, now);
  const start = addDays(end, -(days - 1));
  const previousEnd = addDays(start, -1);
  const previousStart = addDays(previousEnd, -(days - 1));
  return {
    current: makeRange(start, end),
    previous: makeRange(previousStart, previousEnd),
    label: `last ${days} days vs prior ${days} days`,
  };
}

/**
 * The deep window used by an initial audit: 90 days against the 90 before it.
 *
 * Long enough to expose seasonality and decay, short enough that Search
 * Console's 16-month retention always covers both halves.
 */
export function initialAuditWindow(timezone: string, now: Date = new Date()): ComparisonWindow {
  const window = trailingWindow(90, timezone, now);
  return { ...window, label: 'last 90 days vs prior 90 days' };
}

/** Explicit range with a same-length immediately-preceding comparison period. */
export function explicitWindow(start: string, end: string): ComparisonWindow {
  const length = daysBetween(start, end);
  if (length < 1) throw new Error(`Range end (${end}) must not precede start (${start}).`);
  const previousEnd = addDays(start, -1);
  const previousStart = addDays(previousEnd, -(length - 1));
  return {
    current: { start, end },
    previous: makeRange(previousStart, previousEnd),
    label: `${start}..${end} vs prior ${length} days`,
  };
}

/** `Mar 3 – Mar 9, 2025` style label for report headers. */
export function formatRangeLabel(range: DateRange): string {
  const start = parseDate(range.start);
  const end = parseDate(range.end);
  const monthDay = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const year = end.getUTCFullYear();
  return `${monthDay.format(start)} – ${monthDay.format(end)}, ${year}`;
}

/** Next occurrence of `weekday` (1=Mon) at or after `from`, exclusive of today. */
export function nextWeekday(weekday: number, from: Date): Date {
  const currentDay = isoWeekday(from);
  const delta = (weekday - currentDay + 7) % 7 || 7;
  return addDays(from, delta);
}

export function nowIso(): string {
  return new Date().toISOString();
}
