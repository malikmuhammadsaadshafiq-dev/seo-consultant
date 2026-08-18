/**
 * A realistic synthetic dataset.
 *
 * Deliberately *not* clean. Real Search Console data has long-tail noise,
 * queries that rank on several URLs, pages GA4 knows about that GSC does not,
 * and a handful of genuine technical faults. A fixture without those does not
 * exercise the code that matters, and every detector here exists because real
 * sites hit these cases.
 *
 * The site is a fictional running-shoe retailer. No real customer data appears
 * anywhere in this repository.
 */
import { aggregateMetrics } from '../integrations/search-console.js';
const COLLECTED_AT = '2025-03-10T08:00:00.000Z';
export const FIXTURE_WINDOW = {
    current: { start: '2025-03-03', end: '2025-03-09' },
    previous: { start: '2025-02-24', end: '2025-03-02' },
    label: 'last complete week vs the week before',
};
const gscProvenance = (method) => ({
    source: 'gsc',
    confidence: 'observed',
    collectedAt: COLLECTED_AT,
    method,
});
const ga4Provenance = () => ({
    source: 'ga4',
    confidence: 'observed',
    collectedAt: COLLECTED_AT,
    method: 'runReport[landingPage]',
});
const crawlProvenance = () => ({
    source: 'crawler',
    confidence: 'observed',
    collectedAt: COLLECTED_AT,
    method: 'fetch',
});
/**
 * The seed set.
 *
 * Structured to contain, on purpose:
 *  - a flagship page-2 keyword with heavy impressions (the hero case)
 *  - a clear CTR gap (ranks 4th, earns a fraction of expected clicks)
 *  - a content gap with no page at all
 *  - a three-way cannibalization conflict
 *  - long-tail noise below every reporting threshold
 */
const QUERY_SEEDS = [
    // --- The flagship page-2 opportunity ---
    {
        query: 'best running shoes',
        clicks: 1102,
        impressions: 38421,
        position: 12.4,
        page: '/blog/best-running-shoes',
    },
    {
        query: 'best running shoes 2025',
        clicks: 412,
        impressions: 14203,
        position: 13.1,
        page: '/blog/best-running-shoes',
    },
    {
        query: 'top rated running shoes',
        clicks: 208,
        impressions: 9104,
        position: 14.8,
        page: '/blog/best-running-shoes',
    },
    // --- A CTR gap: ranks well, under-earns clicks ---
    {
        query: 'running shoes for beginners',
        clicks: 91,
        impressions: 12800,
        position: 4.2,
        page: '/blog/beginners-guide',
    },
    {
        query: 'beginner running shoes guide',
        clicks: 34,
        impressions: 4100,
        position: 5.1,
        page: '/blog/beginners-guide',
    },
    // --- Content gap: real demand, no dedicated page ---
    {
        query: 'running shoes for flat feet',
        clicks: 62,
        impressions: 12400,
        position: 18.2,
        page: '/blog/best-running-shoes',
    },
    {
        query: 'flat feet running shoes support',
        clicks: 18,
        impressions: 5200,
        position: 19.4,
        page: '/blog/best-running-shoes',
    },
    {
        query: 'best running shoes flat feet',
        clicks: 24,
        impressions: 6800,
        position: 17.9,
        page: '/blog/best-running-shoes',
    },
    // --- Trail cluster, partially served ---
    {
        query: 'trail running shoes',
        clicks: 340,
        impressions: 8900,
        position: 9.4,
        page: '/blog/trail-running-guide',
    },
    {
        query: 'best trail running shoes',
        clicks: 156,
        impressions: 6200,
        position: 11.8,
        page: '/blog/trail-running-guide',
    },
    {
        query: 'trail running shoes waterproof',
        clicks: 22,
        impressions: 3100,
        position: 21.5,
        page: '/blog/trail-running-guide',
    },
    // --- Cannibalization: three URLs, none ranking well ---
    {
        query: 'running shoe reviews',
        clicks: 88,
        impressions: 7400,
        position: 11.2,
        page: '/blog/running-shoe-reviews',
        alsoOn: [
            { page: '/blog/best-running-shoes', clicks: 41, impressions: 3900, position: 13.8 },
            { page: '/reviews', clicks: 26, impressions: 2600, position: 15.1 },
        ],
    },
    // --- Commercial pages ---
    {
        query: 'buy running shoes online',
        clicks: 512,
        impressions: 6100,
        position: 3.2,
        page: '/products/running-shoes',
    },
    {
        query: 'running shoes sale',
        clicks: 289,
        impressions: 4800,
        position: 4.1,
        page: '/products/running-shoes',
    },
    {
        query: 'trail runners for sale',
        clicks: 96,
        impressions: 2200,
        position: 8.7,
        page: '/products/trail-runners',
    },
    // --- Sizing, unserved ---
    {
        query: 'running shoe size guide',
        clicks: 12,
        impressions: 4200,
        position: 24.1,
        page: '/blog/best-running-shoes',
    },
    {
        query: 'how to measure running shoe size',
        clicks: 8,
        impressions: 2900,
        position: 26.3,
        page: '/blog/best-running-shoes',
    },
    // --- Brand / navigational ---
    { query: 'stride labs', clicks: 890, impressions: 1200, position: 1.1, page: '/' },
    { query: 'stride labs shoes', clicks: 245, impressions: 620, position: 1.4, page: '/' },
    // --- Orphan page with real traffic ---
    {
        query: 'running shoe care tips',
        clicks: 145,
        impressions: 3800,
        position: 6.8,
        page: '/blog/shoe-care',
    },
    // --- Long-tail noise, below every threshold ---
    {
        query: 'do running shoes matter',
        clicks: 2,
        impressions: 41,
        position: 32.1,
        page: '/blog/beginners-guide',
    },
    {
        query: 'running shoes squeaking',
        clicks: 1,
        impressions: 28,
        position: 44.2,
        page: '/blog/shoe-care',
    },
    {
        query: 'what running shoes do pros wear',
        clicks: 0,
        impressions: 19,
        position: 51.8,
        page: '/blog/best-running-shoes',
    },
];
function buildQueryRecords(seeds, scale = 1) {
    return seeds.map((seed) => {
        const clicks = Math.round(seed.clicks * scale);
        const impressions = Math.round(seed.impressions * scale);
        return {
            query: seed.query,
            clicks,
            impressions,
            ctr: impressions > 0 ? clicks / impressions : 0,
            position: seed.position,
            provenance: gscProvenance('searchanalytics.query[query]'),
        };
    });
}
function buildQueryPageRecords(seeds, scale = 1) {
    const records = [];
    for (const seed of seeds) {
        const primaryClicks = Math.round(seed.clicks * scale);
        const primaryImpressions = Math.round(seed.impressions * scale);
        records.push({
            query: seed.query,
            page: seed.page,
            clicks: primaryClicks,
            impressions: primaryImpressions,
            ctr: primaryImpressions > 0 ? primaryClicks / primaryImpressions : 0,
            position: seed.position,
            provenance: gscProvenance('searchanalytics.query[query,page]'),
        });
        for (const extra of seed.alsoOn ?? []) {
            const clicks = Math.round(extra.clicks * scale);
            const impressions = Math.round(extra.impressions * scale);
            records.push({
                query: seed.query,
                page: extra.page,
                clicks,
                impressions,
                ctr: impressions > 0 ? clicks / impressions : 0,
                position: extra.position,
                provenance: gscProvenance('searchanalytics.query[query,page]'),
            });
        }
    }
    return records;
}
/** Page totals, aggregated from the query-page join so the numbers reconcile. */
function buildPageRecords(queryPages) {
    const byPage = new Map();
    for (const record of queryPages) {
        const existing = byPage.get(record.page);
        if (existing)
            existing.push(record);
        else
            byPage.set(record.page, [record]);
    }
    return [...byPage.entries()].map(([page, records]) => {
        const metrics = aggregateMetrics(records);
        return {
            page,
            ...metrics,
            provenance: gscProvenance('searchanalytics.query[page]'),
        };
    });
}
export function buildSearchFixture(scale = 1, range = FIXTURE_WINDOW.current) {
    const queries = buildQueryRecords(QUERY_SEEDS, scale);
    const queryPages = buildQueryPageRecords(QUERY_SEEDS, scale);
    const pages = buildPageRecords(queryPages);
    return {
        range,
        totals: aggregateMetrics(pages),
        queries,
        pages,
        queryPages,
    };
}
const ANALYTICS_SEEDS = [
    {
        path: '/blog/best-running-shoes',
        sessions: 1180,
        engagementRate: 0.68,
        conversions: 37,
        revenue: 4210,
    },
    {
        path: '/blog/beginners-guide',
        sessions: 142,
        engagementRate: 0.71,
        conversions: 4,
        revenue: 380,
    },
    {
        path: '/blog/trail-running-guide',
        sessions: 388,
        engagementRate: 0.64,
        conversions: 11,
        revenue: 1290,
    },
    {
        path: '/blog/running-shoe-reviews',
        sessions: 96,
        engagementRate: 0.59,
        conversions: 2,
        revenue: 210,
    },
    {
        path: '/products/running-shoes',
        sessions: 842,
        engagementRate: 0.55,
        conversions: 96,
        revenue: 18420,
    },
    {
        path: '/products/trail-runners',
        sessions: 104,
        engagementRate: 0.52,
        conversions: 14,
        revenue: 3400,
    },
    { path: '/blog/shoe-care', sessions: 158, engagementRate: 0.74, conversions: 1, revenue: 45 },
    { path: '/', sessions: 1210, engagementRate: 0.41, conversions: 18, revenue: 2100 },
    // A page GA4 sees but Search Console does not report - exercises the
    // union logic in the insight index.
    {
        path: '/blog/marathon-training',
        sessions: 62,
        engagementRate: 0.81,
        conversions: 0,
        revenue: 0,
    },
];
export function buildAnalyticsFixture(scale = 1, range = FIXTURE_WINDOW.current) {
    const organicLandingPages = ANALYTICS_SEEDS.map((seed) => {
        const sessions = Math.round(seed.sessions * scale);
        return {
            path: seed.path,
            sessions,
            users: Math.round(sessions * 0.86),
            engagedSessions: Math.round(sessions * seed.engagementRate),
            engagementRate: seed.engagementRate,
            averageEngagementTime: 96,
            conversions: Math.round(seed.conversions * scale),
            revenue: Math.round(seed.revenue * scale),
            provenance: ga4Provenance(),
        };
    });
    const sessions = organicLandingPages.reduce((acc, page) => acc + page.sessions, 0);
    return {
        range,
        totals: {
            sessions,
            users: organicLandingPages.reduce((acc, page) => acc + page.users, 0),
            engagedSessions: organicLandingPages.reduce((acc, page) => acc + page.engagedSessions, 0),
            conversions: organicLandingPages.reduce((acc, page) => acc + page.conversions, 0),
            revenue: organicLandingPages.reduce((acc, page) => acc + page.revenue, 0),
        },
        organicLandingPages,
        channels: [
            { channel: 'Organic Search', sessions, conversions: 183, revenue: 30055 },
            { channel: 'Direct', sessions: 890, conversions: 41, revenue: 8200 },
            { channel: 'Paid Search', sessions: 420, conversions: 33, revenue: 7100 },
        ],
        currency: 'USD',
        conversionEvents: ['purchase'],
    };
}
// ---------------------------------------------------------------------------
// Crawl
// ---------------------------------------------------------------------------
const ORIGIN = 'https://stridelabs.example';
function page(input) {
    return {
        statusCode: 200,
        h1: [],
        h2: [],
        internalLinks: [],
        provenance: crawlProvenance(),
        ...input,
    };
}
function link(href, anchor) {
    return { href: `${ORIGIN}${href}`, anchor };
}
/**
 * The crawl fixture.
 *
 * Contains one instance of each fault class the auditor detects, placed on
 * pages whose traffic makes the severity escalation observable.
 */
export function buildCrawlFixture() {
    return {
        crawledAt: COLLECTED_AT,
        truncated: false,
        failures: [],
        pages: [
            page({
                url: `${ORIGIN}/`,
                title: 'Stride Labs — Running Shoes & Gear',
                metaDescription: 'Running shoes, trail runners and gear tested by real runners.',
                h1: ['Running shoes built for real miles'],
                canonical: `${ORIGIN}/`,
                wordCount: 640,
                internalLinks: [
                    link('/products/running-shoes', 'Shop running shoes'),
                    link('/blog/best-running-shoes', 'Best running shoes'),
                    link('/blog/trail-running-guide', 'Trail running guide'),
                    link('/blog/beginners-guide', 'New to running?'),
                ],
            }),
            // Flagship page. Title is over-long, which the auditor flags.
            page({
                url: `${ORIGIN}/blog/best-running-shoes`,
                title: 'The Best Running Shoes of 2025: Our Complete Guide to Every Category and Terrain',
                metaDescription: 'We tested 40 pairs to find the best running shoes of 2025.',
                h1: ['The Best Running Shoes of 2025'],
                h2: ['How we tested', 'Best overall', 'Best for beginners', 'Best budget pick'],
                canonical: `${ORIGIN}/blog/best-running-shoes`,
                wordCount: 3200,
                internalLinks: [
                    link('/products/running-shoes', 'shop our picks'),
                    link('/blog/beginners-guide', 'new runner guide'),
                ],
            }),
            // Cross-canonical on a page with traffic: the high-severity case.
            page({
                url: `${ORIGIN}/blog/beginners-guide`,
                title: 'Running Shoes for Beginners',
                metaDescription: 'A beginner guide to choosing running shoes.',
                h1: ['Running Shoes for Beginners'],
                h2: ['Start here', 'What to look for'],
                canonical: `${ORIGIN}/blog/best-running-shoes`,
                wordCount: 1400,
                internalLinks: [link('/products/running-shoes', 'browse shoes')],
            }),
            page({
                url: `${ORIGIN}/blog/trail-running-guide`,
                title: 'Trail Running Guide',
                metaDescription: 'Everything you need to start trail running.',
                h1: ['Trail Running Guide'],
                h2: ['Terrain', 'Gear'],
                canonical: `${ORIGIN}/blog/trail-running-guide`,
                wordCount: 2100,
                internalLinks: [
                    link('/blog/best-running-shoes', 'road shoe picks'),
                    // Points at a URL that 404s - broken internal link.
                    link('/blog/trail-gear-2024', 'last year gear list'),
                ],
            }),
            // Multiple H1s and a thin body.
            page({
                url: `${ORIGIN}/blog/running-shoe-reviews`,
                title: 'Running Shoe Reviews',
                metaDescription: 'Running shoe reviews.',
                h1: ['Running Shoe Reviews', 'Latest Reviews'],
                canonical: `${ORIGIN}/blog/running-shoe-reviews`,
                wordCount: 210,
                internalLinks: [link('/products/running-shoes', 'shop')],
            }),
            // Duplicate title with /blog/running-shoe-reviews, no canonical.
            page({
                url: `${ORIGIN}/reviews`,
                title: 'Running Shoe Reviews',
                h1: ['Reviews'],
                wordCount: 180,
                internalLinks: [],
            }),
            page({
                url: `${ORIGIN}/products/running-shoes`,
                title: 'Running Shoes | Stride Labs',
                metaDescription: 'Shop road and trail running shoes with free returns.',
                h1: ['Running Shoes'],
                canonical: `${ORIGIN}/products/running-shoes`,
                wordCount: 820,
                internalLinks: [link('/products/trail-runners', 'trail runners')],
            }),
            // Commercial page with revenue and almost no inbound links.
            page({
                url: `${ORIGIN}/products/trail-runners`,
                title: 'Trail Runners',
                h1: ['Trail Running Shoes'],
                canonical: `${ORIGIN}/products/trail-runners`,
                wordCount: 540,
                internalLinks: [],
            }),
            // Orphan: real traffic, no page links to it.
            page({
                url: `${ORIGIN}/blog/shoe-care`,
                title: 'How to Care for Running Shoes',
                metaDescription: 'Make your running shoes last longer with these tips.',
                h1: ['How to Care for Running Shoes'],
                canonical: `${ORIGIN}/blog/shoe-care`,
                wordCount: 1100,
                internalLinks: [link('/products/running-shoes', 'replace your shoes')],
            }),
            // Redirect chain: 3 hops.
            page({
                url: `${ORIGIN}/blog/marathon-training`,
                title: 'Marathon Training Plan',
                h1: ['Marathon Training Plan'],
                canonical: `${ORIGIN}/blog/marathon-training`,
                wordCount: 1600,
                internalLinks: [link('/blog/best-running-shoes', 'shoe guide')],
                redirectChain: [
                    { from: `${ORIGIN}/marathon`, to: `${ORIGIN}/training/marathon`, status: 301 },
                    {
                        from: `${ORIGIN}/training/marathon`,
                        to: `${ORIGIN}/blog/marathon-training`,
                        status: 301,
                    },
                ],
            }),
            // The broken target referenced above.
            page({ url: `${ORIGIN}/blog/trail-gear-2024`, statusCode: 404 }),
        ],
    };
}
// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------
export function buildCapabilities(overrides = {}) {
    const make = (id, required, available) => ({
        id: id,
        status: (available ? 'available' : 'unavailable'),
        required,
        provider: available ? 'fixture' : undefined,
        reason: available ? undefined : 'Not connected in this fixture.',
        remediation: available ? undefined : 'Connect the provider.',
    });
    return {
        capabilities: [
            make('search-console', true, overrides['search-console'] ?? true),
            make('analytics', false, overrides.analytics ?? true),
            make('crawler', false, overrides.crawler ?? true),
            make('backlinks', false, overrides.backlinks ?? false),
            make('performance', false, overrides.performance ?? false),
        ],
        degraded: [],
    };
}
export function buildFixtureDataset(options = {}) {
    const withAnalytics = options.withAnalytics ?? true;
    const withCrawl = options.withCrawl ?? true;
    const withPrevious = options.withPrevious ?? true;
    // Previous period at 88% means the current period shows growth.
    const previousScale = options.previousScale ?? 0.88;
    return {
        siteId: 'stridelabs',
        siteUrl: ORIGIN,
        window: FIXTURE_WINDOW,
        search: buildSearchFixture(1, FIXTURE_WINDOW.current),
        searchPrevious: withPrevious
            ? buildSearchFixture(previousScale, FIXTURE_WINDOW.previous)
            : undefined,
        analytics: withAnalytics ? buildAnalyticsFixture(1, FIXTURE_WINDOW.current) : undefined,
        analyticsPrevious: withAnalytics && withPrevious
            ? buildAnalyticsFixture(previousScale, FIXTURE_WINDOW.previous)
            : undefined,
        crawl: withCrawl ? buildCrawlFixture() : undefined,
        capabilities: buildCapabilities({
            analytics: withAnalytics,
            crawler: withCrawl,
        }),
        collectedAt: COLLECTED_AT,
    };
}
export const FIXTURE_ORIGIN = ORIGIN;
//# sourceMappingURL=fixture.js.map