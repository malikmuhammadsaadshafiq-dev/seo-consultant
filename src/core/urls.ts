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

/** Query parameters that never identify distinct content. */
const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'gbraid',
  'wbraid',
  'fbclid',
  'msclkid',
  'ttclid',
  'twclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref',
  'referrer',
  '_ga',
  '_gl',
  'yclid',
  'dclid',
]);

export function safeParseUrl(value: string, base?: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

/**
 * Reduce any URL or path to its canonical path form.
 *
 * `https://example.com/Blog/Post/?utm_source=x#top` -> `/Blog/Post`
 * Path case is preserved: URLs are case-sensitive after the host, and folding
 * it would merge genuinely distinct pages on case-sensitive servers.
 */
export function toPath(value: string): string {
  const trimmed = value.trim();
  if (trimmed === '') return '/';
  const url = safeParseUrl(trimmed) ?? safeParseUrl(trimmed, 'https://placeholder.invalid');
  if (!url) return normalizePathString(trimmed);
  return normalizePathString(decodePath(url.pathname));
}

function decodePath(pathname: string): string {
  try {
    return decodeURI(pathname);
  } catch {
    return pathname;
  }
}

function normalizePathString(input: string): string {
  let path = input.split('#')[0] ?? '';
  path = path.split('?')[0] ?? '';
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path === '' ? '/' : path;
}

/** Origin without trailing slash, lowercased. `https://Example.com/` -> `https://example.com`. */
export function toOrigin(value: string): string {
  const url = safeParseUrl(value.trim());
  if (url) return `${url.protocol}//${url.host}`.toLowerCase();
  return value.trim().replace(/\/+$/, '').toLowerCase();
}

/** Absolute canonical URL: origin + canonical path. */
export function toAbsolute(pathOrUrl: string, origin: string): string {
  return `${toOrigin(origin)}${toPath(pathOrUrl)}`;
}

/** Registrable-ish hostname with `www.` stripped, for domain comparisons. */
export function toDomain(value: string): string {
  const url = safeParseUrl(value.trim()) ?? safeParseUrl(`https://${value.trim()}`);
  const host = url?.hostname ?? value.trim();
  return host.toLowerCase().replace(/^www\./, '');
}

export function isSameOrigin(a: string, b: string): boolean {
  return toDomain(a) === toDomain(b);
}

/** True for links that should never be treated as crawlable internal links. */
export function isNonHttpLink(href: string): boolean {
  return /^(mailto:|tel:|javascript:|data:|sms:|#)/i.test(href.trim());
}

/** Strips tracking parameters while preserving meaningful ones (e.g. `?p=2`). */
export function stripTrackingParams(value: string): string {
  const url = safeParseUrl(value);
  if (!url) return value;
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
  }
  url.hash = '';
  const search = url.searchParams.toString();
  return `${url.protocol}//${url.host}${normalizePathString(url.pathname)}${search ? `?${search}` : ''}`;
}

/**
 * Convert a Search Console property identifier into a comparable origin.
 * `sc-domain:example.com` -> `https://example.com`
 */
export function siteUrlToOrigin(siteUrl: string): string {
  if (siteUrl.startsWith('sc-domain:')) {
    return `https://${siteUrl.slice('sc-domain:'.length)}`.toLowerCase();
  }
  return toOrigin(siteUrl);
}

/** Human-readable path for reports: root renders as `/` rather than empty. */
export function displayPath(value: string): string {
  return toPath(value);
}

/**
 * Guess a page's role from its URL shape.
 *
 * Used as one signal among several when deciding whether a page is commercial
 * (worth internal links pointed at it) or informational (a good link source).
 * Deliberately conservative - explicit `commercialPathPatterns` on the site
 * config always wins over this heuristic.
 */
export type PageRole = 'commercial' | 'informational' | 'navigational' | 'unknown';

const COMMERCIAL_HINTS = [
  '/product',
  '/products',
  '/shop',
  '/store',
  '/pricing',
  '/plans',
  '/buy',
  '/checkout',
  '/cart',
  '/collections',
  '/service',
  '/services',
  '/solutions',
  '/demo',
  '/trial',
  '/subscribe',
  '/order',
];

const INFORMATIONAL_HINTS = [
  '/blog',
  '/guide',
  '/guides',
  '/learn',
  '/article',
  '/articles',
  '/resources',
  '/how-to',
  '/tutorial',
  '/tutorials',
  '/news',
  '/insights',
  '/docs',
  '/help',
  '/faq',
  '/glossary',
  '/academy',
];

const NAVIGATIONAL_HINTS = [
  '/about',
  '/contact',
  '/careers',
  '/privacy',
  '/terms',
  '/legal',
  '/login',
  '/signin',
  '/account',
  '/sitemap',
  '/search',
];

export function classifyPageRole(
  pathOrUrl: string,
  commercialPatterns: readonly string[] = [],
): PageRole {
  const path = toPath(pathOrUrl).toLowerCase();
  for (const pattern of commercialPatterns) {
    if (matchesPattern(path, pattern)) return 'commercial';
  }
  if (NAVIGATIONAL_HINTS.some((hint) => path === hint || path.startsWith(`${hint}/`))) {
    return 'navigational';
  }
  if (COMMERCIAL_HINTS.some((hint) => path === hint || path.startsWith(`${hint}/`))) {
    return 'commercial';
  }
  if (INFORMATIONAL_HINTS.some((hint) => path === hint || path.startsWith(`${hint}/`))) {
    return 'informational';
  }
  if (path === '/') return 'navigational';
  return 'unknown';
}

/** Glob-lite matcher supporting a trailing `*`, e.g. `/products/*`. */
export function matchesPattern(path: string, pattern: string): boolean {
  const normalizedPattern = pattern.trim().toLowerCase();
  const normalizedPath = path.toLowerCase();
  if (normalizedPattern.endsWith('*')) {
    return normalizedPath.startsWith(normalizedPattern.slice(0, -1));
  }
  return normalizedPath === normalizedPattern || normalizedPath.startsWith(`${normalizedPattern}/`);
}

/** Derive a readable page name from a URL, for report tables. */
export function pageLabel(pathOrUrl: string): string {
  const path = toPath(pathOrUrl);
  if (path === '/') return 'Homepage';
  const last = path.split('/').filter(Boolean).pop() ?? path;
  return last.replace(/[-_]+/g, ' ').replace(/\.\w+$/, '');
}
