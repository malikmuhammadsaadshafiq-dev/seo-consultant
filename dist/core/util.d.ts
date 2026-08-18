/**
 * Small, dependency-free primitives shared across the whole system.
 *
 * Everything here is pure and deterministic. Determinism matters more than it
 * usually would: opportunity IDs must be byte-identical week over week or the
 * historical state layer cannot tell "this is the same opportunity, improved"
 * from "this is a brand new opportunity".
 */
/**
 * A stable, content-addressed identifier.
 *
 * Built only from inputs that identify *what* the thing is, never from
 * metrics or timestamps, so the same finding produces the same id on every
 * run. `page-two:example.com/shoes:best running shoes` -> `p2_9f3c1a...`.
 */
export declare function stableId(prefix: string, ...parts: (string | undefined)[]): string;
export declare function clamp(value: number, min: number, max: number): number;
/** Round to `digits` decimal places, avoiding float dust like 0.30000000000000004. */
export declare function round(value: number, digits?: number): number;
/** Safe division that returns `fallback` instead of NaN/Infinity. */
export declare function ratio(numerator: number, denominator: number, fallback?: number): number;
/** Percentage change from `previous` to `current`. Null when incomparable. */
export declare function percentChange(current: number, previous: number | null): number | null;
export declare function sum(values: readonly number[]): number;
/** Impression-weighted mean. Used for average position, which is never a plain mean. */
export declare function weightedMean(items: readonly {
    value: number;
    weight: number;
}[], fallback?: number): number;
/**
 * Map a value onto 0-1 with diminishing returns.
 *
 * Linear normalization lets a single 500k-impression outlier flatten every
 * other opportunity to zero. A log curve keeps mid-sized opportunities
 * meaningfully separated, which is what a human strategist actually does.
 */
export declare function logNormalize(value: number, midpoint: number): number;
export declare function formatNumber(value: number): string;
export declare function formatCompact(value: number): string;
/** Formats a 0-1 ratio as a percentage string. */
export declare function formatPercent(value: number, digits?: number): string;
export declare function formatCurrency(value: number, currency?: string): string;
export declare function formatSigned(value: number, digits?: number): string;
export declare function titleCase(value: string): string;
export declare function pluralize(count: number, singular: string, plural?: string): string;
/** Truncate for display without cutting mid-word where avoidable. */
export declare function truncate(value: string, max: number): string;
export declare function groupBy<T, K extends string>(items: readonly T[], key: (item: T) => K): Map<K, T[]>;
export declare function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[];
/** Sorts descending by `score`, returning a new array. */
export declare function sortByDesc<T>(items: readonly T[], score: (item: T) => number): T[];
export declare function take<T>(items: readonly T[], count: number): T[];
/** Lowercased, punctuation-stripped, stop-worded tokens. */
export declare function tokenize(value: string): string[];
/** Crude but effective English singularization for token matching. */
export declare function stem(token: string): string;
export declare function stemAll(tokens: readonly string[]): string[];
/** Jaccard similarity over stemmed tokens. 0 = unrelated, 1 = identical. */
export declare function tokenSimilarity(a: string, b: string): number;
/** True when every stemmed token of `needle` appears in `haystack`. */
export declare function containsAllTokens(haystack: string, needle: string): boolean;
export declare function slugify(value: string): string;
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export declare function sleep(ms: number): Promise<void>;
//# sourceMappingURL=util.d.ts.map