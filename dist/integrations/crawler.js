/**
 * Website crawling.
 *
 * Search Console and GA4 cannot see titles, canonicals, headings or internal
 * links, so a crawl is required for technical and internal-link analysis.
 *
 * This ships a built-in crawler rather than making a paid provider mandatory:
 * technical SEO is core to the product, and requiring a Firecrawl key before
 * the plugin can find a canonical bug would be a bad trade. A Firecrawl
 * adapter is provided for sites that need JavaScript rendering, which the
 * built-in crawler deliberately does not do.
 *
 * Crawling etiquette is not optional. The built-in crawler:
 *   - fetches and honours robots.txt, including Disallow and Crawl-delay
 *   - identifies itself honestly in the User-Agent
 *   - limits concurrency and paces requests
 *   - obeys a hard page cap so it can never run away on a large site
 */
import { SeoError } from '../core/errors.js';
import { isNonHttpLink, isSameOrigin, safeParseUrl, toOrigin, toPath } from '../core/urls.js';
import { sleep } from '../core/util.js';
const USER_AGENT = 'Mozilla/5.0 (compatible; SeoConsultantBot/1.0; +https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant)';
const DEFAULTS = {
    maxPages: 200,
    concurrency: 4,
    delayMs: 250,
    timeoutMs: 15_000,
};
function provenance(collectedAt, method) {
    return { source: 'crawler', confidence: 'observed', collectedAt, method };
}
/**
 * Parse robots.txt, honouring the record that applies to us.
 *
 * A `User-agent: *` group applies unless a group names our bot specifically,
 * in which case the specific group wins - which is what the standard requires.
 */
export function parseRobots(text, userAgent = 'seoconsultantbot') {
    const lines = text.split(/\r?\n/);
    const groups = [];
    const sitemaps = [];
    let current = null;
    let lastWasAgent = false;
    for (const rawLine of lines) {
        const line = rawLine.split('#')[0]?.trim() ?? '';
        if (line === '')
            continue;
        const separatorIndex = line.indexOf(':');
        if (separatorIndex === -1)
            continue;
        const field = line.slice(0, separatorIndex).trim().toLowerCase();
        const value = line.slice(separatorIndex + 1).trim();
        if (field === 'sitemap') {
            sitemaps.push(value);
            continue;
        }
        if (field === 'user-agent') {
            if (!current || !lastWasAgent) {
                current = { agents: [], disallow: [], allow: [], delay: 0 };
                groups.push(current);
            }
            current.agents.push(value.toLowerCase());
            lastWasAgent = true;
            continue;
        }
        lastWasAgent = false;
        if (!current)
            continue;
        if (field === 'disallow')
            current.disallow.push(value);
        else if (field === 'allow')
            current.allow.push(value);
        else if (field === 'crawl-delay') {
            const parsed = Number.parseFloat(value);
            if (Number.isFinite(parsed))
                current.delay = parsed;
        }
    }
    const specific = groups.find((group) => group.agents.some((agent) => agent === userAgent));
    const wildcard = groups.find((group) => group.agents.includes('*'));
    const applicable = specific ?? wildcard;
    return {
        disallow: applicable?.disallow.filter((rule) => rule !== '') ?? [],
        allow: applicable?.allow ?? [],
        crawlDelayMs: Math.round((applicable?.delay ?? 0) * 1000),
        sitemaps,
    };
}
export function isAllowedByRobots(path, rules) {
    const matchLength = (patterns) => {
        let longest = -1;
        for (const pattern of patterns) {
            if (matchesRobotsPattern(path, pattern) && pattern.length > longest)
                longest = pattern.length;
        }
        return longest;
    };
    const allowLength = matchLength(rules.allow);
    const disallowLength = matchLength(rules.disallow);
    if (disallowLength === -1)
        return true;
    // Longest match wins; ties go to Allow, per Google's implementation.
    return allowLength >= disallowLength;
}
function matchesRobotsPattern(path, pattern) {
    if (pattern === '')
        return false;
    const anchoredEnd = pattern.endsWith('$');
    const body = anchoredEnd ? pattern.slice(0, -1) : pattern;
    const segments = body.split('*');
    let index = 0;
    for (let i = 0; i < segments.length; i += 1) {
        const segment = segments[i] ?? '';
        if (segment === '')
            continue;
        const found = i === 0 ? (path.startsWith(segment) ? 0 : -1) : path.indexOf(segment, index);
        if (found === -1)
            return false;
        index = found + segment.length;
    }
    return anchoredEnd ? index === path.length : true;
}
// ---------------------------------------------------------------------------
// HTML extraction
// ---------------------------------------------------------------------------
/** Remove content that must not contribute to link or word extraction. */
function stripNonContent(html) {
    return html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ');
}
function decodeEntities(value) {
    const named = {
        amp: '&',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
        nbsp: ' ',
        mdash: '—',
        ndash: '–',
        hellip: '…',
        rsquo: '’',
        lsquo: '‘',
        ldquo: '“',
        rdquo: '”',
    };
    return value
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
        .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}
function cleanText(value) {
    return decodeEntities(value.replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
}
function matchAll(html, pattern) {
    return [...html.matchAll(pattern)].map((match) => cleanText(match[1] ?? '')).filter(Boolean);
}
/** Read a `<meta>` content value by name or property. */
function metaContent(html, attribute, value) {
    const pattern = new RegExp(`<meta[^>]*${attribute}=["']${value}["'][^>]*content=["']([^"']*)["']`, 'i');
    const reversed = new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attribute}=["']${value}["']`, 'i');
    const match = pattern.exec(html) ?? reversed.exec(html);
    return match?.[1] ? decodeEntities(match[1]).trim() : undefined;
}
/**
 * Extract the SEO-relevant surface of an HTML document.
 *
 * Regex parsing is a deliberate trade: a full DOM parser would add a heavy
 * dependency for a fixed, well-defined extraction set. Every pattern here is
 * anchored and the input is pre-stripped of scripts, styles and comments.
 */
export function parseHtml(html, baseUrl) {
    const cleaned = stripNonContent(html);
    const head = cleaned.slice(0, 200_000);
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
    const canonicalMatch = /<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i.exec(head) ??
        /<link[^>]*href=["']([^"']*)["'][^>]*rel=["']canonical["']/i.exec(head);
    const body = cleaned.replace(/<head\b[\s\S]*?<\/head>/i, ' ');
    const text = cleanText(body);
    const links = [];
    const seen = new Set();
    for (const match of cleaned.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
        const attributes = match[1] ?? '';
        const hrefMatch = /href=["']([^"']*)["']/i.exec(attributes);
        const href = hrefMatch?.[1]?.trim();
        if (!href || isNonHttpLink(href))
            continue;
        const absolute = safeParseUrl(href, baseUrl);
        if (!absolute || !/^https?:$/.test(absolute.protocol))
            continue;
        absolute.hash = '';
        const key = `${absolute.href}|${cleanText(match[2] ?? '')}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        const relMatch = /rel=["']([^"']*)["']/i.exec(attributes);
        links.push({
            href: absolute.href,
            anchor: cleanText(match[2] ?? ''),
            rel: relMatch?.[1]?.toLowerCase(),
        });
    }
    return {
        title: titleMatch?.[1] ? cleanText(titleMatch[1]) : undefined,
        metaDescription: metaContent(head, 'name', 'description'),
        canonical: canonicalMatch?.[1] ? decodeEntities(canonicalMatch[1]).trim() : undefined,
        robotsMeta: metaContent(head, 'name', 'robots')?.toLowerCase(),
        h1: matchAll(cleaned, /<h1[^>]*>([\s\S]*?)<\/h1>/gi),
        h2: matchAll(cleaned, /<h2[^>]*>([\s\S]*?)<\/h2>/gi),
        wordCount: text ? text.split(/\s+/).length : 0,
        links,
    };
}
// ---------------------------------------------------------------------------
// The crawler
// ---------------------------------------------------------------------------
export class SiteCrawler {
    options;
    fetchImpl;
    robots = { disallow: [], allow: [], crawlDelayMs: 0, sitemaps: [] };
    constructor(options) {
        this.options = {
            origin: toOrigin(options.origin),
            seedPaths: options.seedPaths ?? [],
            maxPages: options.maxPages ?? DEFAULTS.maxPages,
            concurrency: Math.max(1, Math.min(options.concurrency ?? DEFAULTS.concurrency, 8)),
            delayMs: options.delayMs ?? DEFAULTS.delayMs,
            timeoutMs: options.timeoutMs ?? DEFAULTS.timeoutMs,
            respectRobots: options.respectRobots ?? true,
            logger: options.logger,
        };
        this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    }
    async crawl() {
        const { origin, logger } = this.options;
        const collectedAt = new Date().toISOString();
        if (this.options.respectRobots) {
            this.robots = await this.loadRobots();
            if (this.robots.crawlDelayMs > this.options.delayMs) {
                logger.debug(`robots.txt requests a ${this.robots.crawlDelayMs}ms crawl delay; honouring it`);
            }
        }
        const queue = ['/', ...this.options.seedPaths.map(toPath)];
        const queued = new Set(queue);
        const pages = [];
        const failures = [];
        const delay = Math.max(this.options.delayMs, this.robots.crawlDelayMs);
        const worker = async () => {
            for (;;) {
                if (pages.length + failures.length >= this.options.maxPages)
                    return;
                const path = queue.shift();
                if (path === undefined)
                    return;
                if (this.options.respectRobots && !isAllowedByRobots(path, this.robots)) {
                    logger.debug(`skipping ${path} (disallowed by robots.txt)`);
                    continue;
                }
                try {
                    const page = await this.fetchPage(`${origin}${path}`, collectedAt);
                    pages.push(page);
                    for (const link of page.internalLinks) {
                        if (!isSameOrigin(link.href, origin))
                            continue;
                        const nextPath = toPath(link.href);
                        if (queued.has(nextPath) || queued.size >= this.options.maxPages * 2)
                            continue;
                        queued.add(nextPath);
                        queue.push(nextPath);
                    }
                }
                catch (error) {
                    failures.push({
                        url: `${origin}${path}`,
                        reason: error instanceof Error ? error.message : String(error),
                    });
                }
                if (delay > 0)
                    await sleep(delay);
            }
        };
        await Promise.all(Array.from({ length: this.options.concurrency }, worker));
        if (pages.length === 0) {
            throw new SeoError({
                code: 'SITE_UNREACHABLE',
                message: `Could not crawl any page of ${origin}.`,
                cause: failures[0]?.reason ??
                    'Every request failed. The site may be down, blocking automated clients, or behind authentication.',
                remediation: 'Confirm the site URL is correct and publicly reachable. If a WAF is blocking the crawler, allowlist the SeoConsultantBot user agent or connect Firecrawl with --crawler firecrawl.',
                stillWorks: [
                    'Search Console analysis (keyword opportunities, CTR gaps, content gaps)',
                    'GA4 traffic and conversion analysis',
                ],
            });
        }
        return {
            crawledAt: collectedAt,
            pages,
            failures,
            truncated: queue.length > 0 || pages.length + failures.length >= this.options.maxPages,
        };
    }
    async loadRobots() {
        try {
            const response = await this.request(`${this.options.origin}/robots.txt`);
            if (!response.ok)
                return this.robots;
            return parseRobots(await response.text());
        }
        catch {
            // A missing or unreachable robots.txt means "no restrictions".
            return this.robots;
        }
    }
    /**
     * Fetch one page, recording the redirect chain hop by hop.
     *
     * Redirects are followed manually (`redirect: 'manual'`) because the chain
     * itself is a finding: a 4-hop chain to a high-traffic page is a real,
     * reportable problem that `redirect: 'follow'` would hide entirely.
     */
    async fetchPage(url, collectedAt) {
        const chain = [];
        let currentUrl = url;
        let response = null;
        for (let hop = 0; hop < 10; hop += 1) {
            response = await this.request(currentUrl);
            if (response.status >= 300 && response.status < 400) {
                const location = response.headers.get('location');
                if (!location)
                    break;
                const next = safeParseUrl(location, currentUrl);
                if (!next)
                    break;
                chain.push({ from: currentUrl, to: next.href, status: response.status });
                if (chain.some((existing) => existing.from === next.href)) {
                    // Loop detected - stop and let the audit report it.
                    break;
                }
                currentUrl = next.href;
                continue;
            }
            break;
        }
        if (!response)
            throw new Error(`No response from ${url}`);
        const contentType = response.headers.get('content-type') ?? '';
        if (response.ok && !contentType.includes('html')) {
            return {
                url: currentUrl,
                statusCode: response.status,
                h1: [],
                h2: [],
                internalLinks: [],
                redirectChain: chain.length > 0 ? chain : undefined,
                provenance: provenance(collectedAt, 'fetch'),
            };
        }
        const html = response.ok ? await response.text() : '';
        const parsed = html ? parseHtml(html, currentUrl) : null;
        const internalLinks = (parsed?.links ?? []).filter((link) => isSameOrigin(link.href, this.options.origin));
        return {
            url: currentUrl,
            statusCode: response.status,
            title: parsed?.title,
            metaDescription: parsed?.metaDescription,
            h1: parsed?.h1 ?? [],
            h2: parsed?.h2 ?? [],
            canonical: parsed?.canonical,
            robotsMeta: parsed?.robotsMeta,
            wordCount: parsed?.wordCount,
            internalLinks,
            externalLinkCount: (parsed?.links.length ?? 0) - internalLinks.length,
            redirectChain: chain.length > 0 ? chain : undefined,
            provenance: provenance(collectedAt, 'fetch'),
        };
    }
    async request(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
        try {
            return await this.fetchImpl(url, {
                redirect: 'manual',
                signal: controller.signal,
                headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
            });
        }
        finally {
            clearTimeout(timer);
        }
    }
}
// ---------------------------------------------------------------------------
// Firecrawl adapter (optional, for JavaScript-rendered sites)
// ---------------------------------------------------------------------------
/**
 * Normalize a Firecrawl scrape response into a `CrawledPage`.
 *
 * Kept as a pure function so the adapter is testable without a Firecrawl key,
 * and so the same normalization serves MCP-mode ingestion.
 */
export function normalizeFirecrawlPage(raw, collectedAt) {
    if (typeof raw !== 'object' || raw === null)
        return null;
    const record = raw;
    const data = (record.data ?? record);
    const metadata = (data.metadata ?? {});
    const url = String(metadata.sourceURL ?? metadata.url ?? data.url ?? '');
    if (!url)
        return null;
    const html = typeof data.html === 'string'
        ? data.html
        : typeof data.rawHtml === 'string'
            ? data.rawHtml
            : '';
    const parsed = html ? parseHtml(html, url) : null;
    const statusCode = Number(metadata.statusCode ?? metadata.pageStatusCode ?? 200);
    return {
        url,
        statusCode: Number.isFinite(statusCode) ? statusCode : 200,
        title: typeof metadata.title === 'string' ? metadata.title : parsed?.title,
        metaDescription: typeof metadata.description === 'string' ? metadata.description : parsed?.metaDescription,
        h1: parsed?.h1 ?? [],
        h2: parsed?.h2 ?? [],
        canonical: typeof metadata.canonical === 'string' ? metadata.canonical : parsed?.canonical,
        robotsMeta: typeof metadata.robots === 'string' ? metadata.robots.toLowerCase() : parsed?.robotsMeta,
        wordCount: parsed?.wordCount,
        internalLinks: (parsed?.links ?? []).filter((link) => isSameOrigin(link.href, url)),
        provenance: {
            source: 'crawler',
            confidence: 'observed',
            collectedAt,
            method: 'firecrawl.scrape',
        },
    };
}
//# sourceMappingURL=crawler.js.map