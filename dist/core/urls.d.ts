/**
 * URL normalization.
 *
 * Joining Search Console to GA4 is the highest-value operation in this system,
 * and it is entirely a URL-matching problem. GSC reports absolute URLs
 * (`https://example.com/blog/post/`), GA4 reports paths (`/blog/post`), and
 * crawlers report whatever the site served. Without one canonical form, the
 * join silently produces zero matches and every downstream insight is wrong
 * while looking perfectly plausible.
 *
 * The canonical form used everywhere in this codebase is: **path only, leading
 * slash, no trailing slash (except root), no query, no fragment, lowercased
 * host when comparing origins**.
 */
export declare function safeParseUrl(value: string, base?: string): URL | null;
/**
 * Reduce any URL or path to its canonical path form.
 *
 * `https://example.com/Blog/Post/?utm_source=x#top` -> `/Blog/Post`
 * Path case is preserved: URLs are case-sensitive after the host, and folding
 * it would merge genuinely distinct pages on case-sensitive servers.
 */
export declare function toPath(value: string): string;
/** Origin without trailing slash, lowercased. `https://Example.com/` -> `https://example.com`. */
export declare function toOrigin(value: string): string;
/** Absolute canonical URL: origin + canonical path. */
export declare function toAbsolute(pathOrUrl: string, origin: string): string;
/** Registrable-ish hostname with `www.` stripped, for domain comparisons. */
export declare function toDomain(value: string): string;
export declare function isSameOrigin(a: string, b: string): boolean;
/** True for links that should never be treated as crawlable internal links. */
export declare function isNonHttpLink(href: string): boolean;
/** Strips tracking parameters while preserving meaningful ones (e.g. `?p=2`). */
export declare function stripTrackingParams(value: string): string;
/**
 * Convert a Search Console property identifier into a comparable origin.
 * `sc-domain:example.com` -> `https://example.com`
 */
export declare function siteUrlToOrigin(siteUrl: string): string;
/** Human-readable path for reports: root renders as `/` rather than empty. */
export declare function displayPath(value: string): string;
/**
 * Guess a page's role from its URL shape.
 *
 * Used as one signal among several when deciding whether a page is commercial
 * (worth internal links pointed at it) or informational (a good link source).
 * Deliberately conservative - explicit `commercialPathPatterns` on the site
 * config always wins over this heuristic.
 */
export type PageRole = 'commercial' | 'informational' | 'navigational' | 'unknown';
export declare function classifyPageRole(pathOrUrl: string, commercialPatterns?: readonly string[]): PageRole;
/** Glob-lite matcher supporting a trailing `*`, e.g. `/products/*`. */
export declare function matchesPattern(path: string, pattern: string): boolean;
/** Derive a readable page name from a URL, for report tables. */
export declare function pageLabel(pathOrUrl: string): string;
//# sourceMappingURL=urls.d.ts.map