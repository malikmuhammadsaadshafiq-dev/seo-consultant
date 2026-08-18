/**
 * The normalized SEO domain model.
 *
 * Every skill in this plugin reads these types and nothing else. Provider
 * responses (Search Console, GA4, crawlers, backlink vendors) are translated
 * into this shape exactly once, in `src/integrations`, so that analysis code
 * never has to know which vendor a number came from - only what it means and
 * how much it can be trusted.
 */

// ---------------------------------------------------------------------------
// Provenance - the backbone of the data-integrity guarantee
// ---------------------------------------------------------------------------

/** Systems that can originate a fact. `derived` means we computed it ourselves. */
export type DataSource = 'gsc' | 'ga4' | 'crawler' | 'backlinks' | 'psi' | 'derived';

/**
 * How much weight a consumer may place on a value.
 *
 * - `observed` - reported directly by a provider API. Safe to quote verbatim.
 * - `derived`  - deterministic arithmetic over observed values (CTR, deltas).
 * - `modeled`  - output of an explicit, documented formula with assumptions
 *                (e.g. click potential from a CTR-by-position curve).
 * - `inferred` - a judgement call (intent classification, topical grouping).
 *
 * Anything that is not `observed` or `derived` must be labelled as such
 * wherever it is surfaced to a user. See `docs/data-integrity.md`.
 */
export type Confidence = 'observed' | 'derived' | 'modeled' | 'inferred';

/** Where a value came from, and when. Attached to every non-trivial record. */
export interface Provenance {
  readonly source: DataSource;
  readonly confidence: Confidence;
  /** ISO-8601 timestamp of collection. */
  readonly collectedAt: string;
  /** Provider operation that produced this, e.g. `searchanalytics.query`. */
  readonly method?: string;
  /** Assumptions a reader needs in order to interpret a modeled value. */
  readonly assumptions?: readonly string[];
}

/** A single citable fact backing a recommendation. */
export interface Evidence {
  readonly label: string;
  readonly value: string | number;
  readonly source: DataSource;
  readonly confidence: Confidence;
  /** Optional supporting context, e.g. "vs 8,102 in the prior period". */
  readonly comparison?: string;
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

/** Inclusive date range in `YYYY-MM-DD` form, always in the property timezone. */
export interface DateRange {
  readonly start: string;
  readonly end: string;
}

/** A current window paired with the window it should be judged against. */
export interface ComparisonWindow {
  readonly current: DateRange;
  readonly previous: DateRange;
  /** Human label, e.g. "last 7 days vs prior 7 days". */
  readonly label: string;
}

// ---------------------------------------------------------------------------
// Workspace / site / property (multi-tenant from day one)
// ---------------------------------------------------------------------------

/**
 * Top-level tenant. One workspace holds many sites, which is what lets an
 * agency run this for every client without a rewrite.
 */
export interface Workspace {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly sites: readonly Site[];
  /** IANA timezone used for scheduling and week boundaries. */
  readonly timezone: string;
}

export interface Site {
  readonly id: string;
  readonly name: string;
  /** Canonical origin, e.g. `https://example.com`. No trailing slash. */
  readonly url: string;
  readonly gsc?: GscPropertyRef;
  readonly ga4?: Ga4PropertyRef;
  /** Path prefixes treated as commercial/money pages for prioritization. */
  readonly commercialPathPatterns?: readonly string[];
  /** Currency reported by GA4, e.g. `USD`. */
  readonly currency?: string;
}

export interface GscPropertyRef {
  /** `sc-domain:example.com` or `https://example.com/`. */
  readonly siteUrl: string;
  readonly permissionLevel?: string;
}

export interface Ga4PropertyRef {
  /** Numeric GA4 property id, without the `properties/` prefix. */
  readonly propertyId: string;
  readonly displayName?: string;
}

// ---------------------------------------------------------------------------
// Search Console
// ---------------------------------------------------------------------------

/** The four metrics Search Console reports for any dimension slice. */
export interface SearchMetrics {
  readonly clicks: number;
  readonly impressions: number;
  /** 0-1, as reported by GSC (not a percentage). */
  readonly ctr: number;
  /** 1-indexed average position. Lower is better. */
  readonly position: number;
}

export interface QueryRecord extends SearchMetrics {
  readonly query: string;
  readonly provenance: Provenance;
}

export interface PageRecord extends SearchMetrics {
  readonly page: string;
  readonly provenance: Provenance;
}

/**
 * The query-to-page join. This is the single most valuable GSC slice: it is
 * what turns "this keyword ranks 12th" into "this *page* ranks 12th for this
 * keyword, so here is the page to edit".
 */
export interface QueryPageRecord extends SearchMetrics {
  readonly query: string;
  readonly page: string;
  readonly provenance: Provenance;
}

export interface DimensionSlice extends SearchMetrics {
  readonly key: string;
}

export interface SearchDataset {
  readonly range: DateRange;
  readonly totals: SearchMetrics;
  readonly queries: readonly QueryRecord[];
  readonly pages: readonly PageRecord[];
  readonly queryPages: readonly QueryPageRecord[];
  /** Optional device / country splits when collected. */
  readonly byDevice?: readonly DimensionSlice[];
  readonly byCountry?: readonly DimensionSlice[];
}

// ---------------------------------------------------------------------------
// Analytics (GA4)
// ---------------------------------------------------------------------------

export interface LandingPageAnalytics {
  /** Path only (`/blog/post`), normalized to match GSC page URLs. */
  readonly path: string;
  readonly sessions: number;
  readonly users: number;
  readonly engagedSessions: number;
  /** 0-1. */
  readonly engagementRate: number;
  readonly averageEngagementTime: number;
  readonly conversions: number;
  readonly revenue: number;
  readonly provenance: Provenance;
}

export interface ChannelAnalytics {
  readonly channel: string;
  readonly sessions: number;
  readonly conversions: number;
  readonly revenue: number;
}

export interface AnalyticsTotals {
  readonly sessions: number;
  readonly users: number;
  readonly engagedSessions: number;
  readonly conversions: number;
  readonly revenue: number;
}

export interface AnalyticsDataset {
  readonly range: DateRange;
  readonly totals: AnalyticsTotals;
  /** Organic-search-only landing page performance. */
  readonly organicLandingPages: readonly LandingPageAnalytics[];
  readonly channels: readonly ChannelAnalytics[];
  readonly currency: string;
  /** Key event names counted as conversions, so reports can name them. */
  readonly conversionEvents: readonly string[];
}

// ---------------------------------------------------------------------------
// Crawl
// ---------------------------------------------------------------------------

export interface OutboundLink {
  readonly href: string;
  readonly anchor: string;
  readonly rel?: string;
}

export interface RedirectHop {
  readonly from: string;
  readonly to: string;
  readonly status: number;
}

export interface CrawledPage {
  readonly url: string;
  readonly statusCode: number;
  readonly title?: string;
  readonly metaDescription?: string;
  readonly h1: readonly string[];
  readonly h2: readonly string[];
  readonly canonical?: string;
  readonly robotsMeta?: string;
  readonly wordCount?: number;
  /** Absolute, same-origin outbound links found in the page body. */
  readonly internalLinks: readonly OutboundLink[];
  readonly externalLinkCount?: number;
  /** Redirect hops followed to reach the final URL, in order. */
  readonly redirectChain?: readonly RedirectHop[];
  readonly provenance: Provenance;
}

export interface CrawlFailure {
  readonly url: string;
  readonly reason: string;
}

export interface CrawlDataset {
  readonly crawledAt: string;
  readonly pages: readonly CrawledPage[];
  /** URLs the crawler attempted but could not retrieve, with the reason. */
  readonly failures: readonly CrawlFailure[];
  readonly truncated: boolean;
}

// ---------------------------------------------------------------------------
// Backlinks (optional provider)
// ---------------------------------------------------------------------------

export interface BacklinkRecord {
  readonly sourceUrl: string;
  readonly sourceDomain: string;
  readonly targetUrl: string;
  readonly anchor?: string;
  readonly domainRating?: number;
  readonly firstSeen?: string;
  readonly lastSeen?: string;
  readonly isNofollow?: boolean;
  /** True when the provider reports the link target now 404s or redirects. */
  readonly isBroken?: boolean;
  readonly provenance: Provenance;
}

export interface BacklinkDataset {
  readonly collectedAt: string;
  readonly provider: string;
  readonly referringDomains: number;
  readonly totalBacklinks: number;
  readonly records: readonly BacklinkRecord[];
  readonly domainRating?: number;
}

// ---------------------------------------------------------------------------
// Page performance (optional provider)
// ---------------------------------------------------------------------------

export interface PagePerformanceRecord {
  readonly url: string;
  readonly strategy: 'mobile' | 'desktop';
  /** 0-100 Lighthouse performance score. */
  readonly performanceScore?: number;
  readonly lcpMs?: number;
  readonly inpMs?: number;
  readonly cls?: number;
  /** True when the numbers come from field data (CrUX) rather than a lab run. */
  readonly fieldData: boolean;
  readonly provenance: Provenance;
}

export interface PerformanceDataset {
  readonly collectedAt: string;
  readonly records: readonly PagePerformanceRecord[];
}

// ---------------------------------------------------------------------------
// Capabilities - the system degrades, it does not break
// ---------------------------------------------------------------------------

export type CapabilityId = 'search-console' | 'analytics' | 'crawler' | 'backlinks' | 'performance';

export type CapabilityStatus = 'available' | 'unavailable' | 'error';

export interface Capability {
  readonly id: CapabilityId;
  readonly status: CapabilityStatus;
  /** Provider that satisfied (or failed to satisfy) the capability. */
  readonly provider?: string;
  /** Required capabilities gate the whole run; optional ones only gate skills. */
  readonly required: boolean;
  /** Why it is unavailable, in language a user can act on. */
  readonly reason?: string;
  /** The concrete next step, e.g. "Run /seo-connect and authorize GA4". */
  readonly remediation?: string;
}

export interface CapabilityReport {
  readonly capabilities: readonly Capability[];
  /** Analyses that cannot run at all given what is connected. */
  readonly degraded: readonly string[];
}

// ---------------------------------------------------------------------------
// The unified dataset every skill consumes
// ---------------------------------------------------------------------------

/**
 * One immutable, fully-normalized view of a site for one period.
 *
 * Skills receive this and never call a provider themselves. That is what keeps
 * eight skills consistent with each other: they cannot disagree about the
 * numbers because they are all reading the same object.
 */
export interface SeoDataset {
  readonly siteId: string;
  readonly siteUrl: string;
  readonly window: ComparisonWindow;
  readonly search: SearchDataset;
  readonly searchPrevious?: SearchDataset;
  readonly analytics?: AnalyticsDataset;
  readonly analyticsPrevious?: AnalyticsDataset;
  readonly crawl?: CrawlDataset;
  readonly backlinks?: BacklinkDataset;
  readonly performance?: PerformanceDataset;
  readonly capabilities: CapabilityReport;
  readonly collectedAt: string;
}

// ---------------------------------------------------------------------------
// Prioritization
// ---------------------------------------------------------------------------

export type Priority = 'critical' | 'high' | 'medium' | 'low';

export type SearchIntent = 'informational' | 'commercial' | 'transactional' | 'navigational';

export type EffortLevel = 'trivial' | 'low' | 'medium' | 'high';

/** One weighted input to a priority decision, kept so the score is auditable. */
export interface PriorityFactor {
  readonly name: string;
  /** Normalized 0-1 contribution before weighting. */
  readonly score: number;
  readonly weight: number;
  readonly explanation: string;
}

export interface PriorityAssessment {
  readonly priority: Priority;
  /** 0-100 composite. */
  readonly score: number;
  readonly factors: readonly PriorityFactor[];
  /** One-paragraph plain-English justification assembled from the factors. */
  readonly rationale: string;
  readonly effort: EffortLevel;
  /** Modeled monthly incremental clicks, when it can be estimated. */
  readonly estimatedMonthlyClicks?: number;
  /** Modeled monthly incremental revenue, when GA4 revenue is connected. */
  readonly estimatedMonthlyRevenue?: number;
}

// ---------------------------------------------------------------------------
// Actions - the "ship the fix" payloads
// ---------------------------------------------------------------------------

export interface InternalLinkRecommendation {
  readonly sourceUrl: string;
  readonly targetUrl: string;
  readonly anchorText: string;
  readonly placement: string;
  readonly reason: string;
  readonly priority: Priority;
}

export interface PageOptimization {
  readonly url: string;
  readonly currentTitle?: string;
  readonly suggestedTitle: string;
  readonly currentH1?: string;
  readonly suggestedH1: string;
  readonly suggestedMetaDescription: string;
  readonly headingsToAdd: readonly string[];
  readonly contentGaps: readonly string[];
  readonly internalLinksToAdd: readonly InternalLinkRecommendation[];
  readonly ctaRecommendation?: string;
  readonly targetQueries: readonly string[];
}

export interface BriefSection {
  readonly heading: string;
  readonly intent: string;
  readonly talkingPoints: readonly string[];
}

export interface ContentBrief {
  readonly workingTitle: string;
  readonly primaryKeyword: string;
  readonly supportingKeywords: readonly string[];
  readonly intent: SearchIntent;
  readonly targetAudience: string;
  readonly suggestedUrl: string;
  readonly outline: readonly BriefSection[];
  readonly internalLinkTargets: readonly string[];
  readonly commercialTarget?: string;
  readonly wordCountTarget: number;
}

export interface DevTicket {
  readonly id: string;
  readonly title: string;
  readonly severity: Priority;
  readonly affectedUrls: readonly string[];
  readonly problem: string;
  readonly expectedBehavior: string;
  readonly evidence: readonly Evidence[];
  readonly acceptanceCriteria: readonly string[];
  readonly estimatedEffort: EffortLevel;
}

export interface OutreachTarget {
  readonly domain: string;
  readonly reason: string;
  readonly suggestedAngle: string;
  readonly evidenceUrls: readonly string[];
}

/** Every opportunity carries exactly one. Never a finding without a fix. */
export type Action =
  | { readonly type: 'content-brief'; readonly brief: ContentBrief }
  | { readonly type: 'page-optimization'; readonly optimization: PageOptimization }
  | { readonly type: 'dev-ticket'; readonly ticket: DevTicket }
  | { readonly type: 'internal-link'; readonly link: InternalLinkRecommendation }
  | { readonly type: 'outreach'; readonly outreach: OutreachTarget }
  | { readonly type: 'monitor'; readonly note: string };

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------

export type OpportunityKind =
  | 'page-two-keyword'
  | 'ctr-gap'
  | 'content-gap'
  | 'content-update'
  | 'cannibalization'
  | 'internal-link'
  | 'technical-issue'
  | 'backlink'
  | 'decay';

/** Lifecycle of an opportunity across weekly runs. */
export type ChangeState = 'new' | 'improved' | 'declining' | 'unchanged' | 'resolved' | 'overdue';

export interface Opportunity {
  /** Stable across weeks so history can be tracked. See `stableId()`. */
  readonly id: string;
  readonly kind: OpportunityKind;
  readonly title: string;
  readonly summary: string;
  readonly url?: string;
  readonly query?: string;
  readonly priority: PriorityAssessment;
  readonly evidence: readonly Evidence[];
  readonly state: ChangeState;
  readonly firstSeen: string;
  readonly lastSeen: string;
  /** The shippable output. Never an opportunity without a deliverable. */
  readonly action: Action;
}

// ---------------------------------------------------------------------------
// Technical SEO
// ---------------------------------------------------------------------------

export type TechnicalIssueType =
  | 'redirect-chain'
  | 'redirect-loop'
  | 'broken-internal-link'
  | 'canonical-missing'
  | 'canonical-mismatch'
  | 'canonical-non-indexable'
  | 'noindex'
  | 'title-missing'
  | 'title-duplicate'
  | 'title-length'
  | 'h1-missing'
  | 'h1-duplicate'
  | 'meta-description-missing'
  | 'meta-description-duplicate'
  | 'orphan-page'
  | 'mixed-protocol'
  | 'thin-content'
  | 'slow-page';

export interface TechnicalIssue {
  readonly id: string;
  readonly type: TechnicalIssueType;
  readonly title: string;
  readonly severity: Priority;
  readonly affectedUrls: readonly string[];
  readonly evidence: readonly Evidence[];
  readonly impact: string;
  readonly recommendation: string;
  readonly ticket: DevTicket;
  readonly state: ChangeState;
  /** Organic clicks on affected URLs in the current window - drives severity. */
  readonly trafficAtRisk: number;
}

// ---------------------------------------------------------------------------
// Content clusters
// ---------------------------------------------------------------------------

export interface ClusterSpoke {
  readonly topic: string;
  readonly queries: readonly string[];
  readonly url?: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly position: number;
}

export interface ClusterGap {
  readonly topic: string;
  readonly queries: readonly string[];
  readonly impressions: number;
  readonly bestPosition: number;
  readonly reason: string;
}

export interface CannibalizationUrl {
  readonly url: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly position: number;
}

export interface CannibalizationSignal {
  readonly query: string;
  readonly urls: readonly CannibalizationUrl[];
  readonly severity: Priority;
  readonly recommendation: string;
}

export interface TopicCluster {
  readonly id: string;
  readonly pillar: string;
  readonly intent: SearchIntent;
  readonly totalImpressions: number;
  readonly totalClicks: number;
  readonly averagePosition: number;
  readonly pillarUrl?: string;
  readonly spokes: readonly ClusterSpoke[];
  readonly gaps: readonly ClusterGap[];
  readonly cannibalization: readonly CannibalizationSignal[];
}

// ---------------------------------------------------------------------------
// Content calendar (persistent across weeks)
// ---------------------------------------------------------------------------

export type CalendarAction =
  'CREATE' | 'UPDATE' | 'MERGE' | 'ADD_INTERNAL_LINKS' | 'WAIT' | 'DEPRIORITIZE';

export type CalendarStatus =
  | 'IDEA'
  | 'PLANNED'
  | 'IN_PROGRESS'
  | 'PUBLISHED'
  | 'UPDATE_REQUIRED'
  | 'COMPLETED'
  | 'DEPRIORITIZED'
  | 'MONITORING';

export interface CalendarBaseline {
  readonly capturedAt: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly position: number;
}

export interface CalendarPerformance {
  readonly measuredAt: string;
  readonly impressions: number;
  readonly clicks: number;
  readonly position: number;
  readonly clicksDelta: number;
  readonly positionDelta: number;
}

export interface CalendarHistoryItem {
  readonly at: string;
  readonly change: string;
  readonly from?: string;
  readonly to?: string;
  readonly reason: string;
}

export interface CalendarEntry {
  readonly id: string;
  readonly topic: string;
  readonly primaryKeyword: string;
  readonly supportingKeywords: readonly string[];
  readonly intent: SearchIntent;
  readonly existingUrl?: string;
  readonly action: CalendarAction;
  readonly priority: Priority;
  readonly priorityScore: number;
  readonly reason: string;
  readonly suggestedTitle: string;
  readonly targetAudience: string;
  readonly recommendedDate: string;
  readonly internalLinkTargets: readonly string[];
  readonly commercialTarget?: string;
  readonly status: CalendarStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string;
  readonly brief?: ContentBrief;
  /** Metrics captured when the entry was created, to measure lift later. */
  readonly baseline?: CalendarBaseline;
  /** Performance observed after publication, filled in on later runs. */
  readonly performanceAfter?: CalendarPerformance;
  /** Append-only audit log of every automated decision about this entry. */
  readonly history: readonly CalendarHistoryItem[];
}

// ---------------------------------------------------------------------------
// Health score
// ---------------------------------------------------------------------------

export type HealthCategoryId =
  'technical' | 'content' | 'visibility' | 'ctr' | 'internal-linking' | 'performance';

export interface HealthCategory {
  readonly id: HealthCategoryId;
  readonly label: string;
  /** 0-100. */
  readonly score: number;
  readonly weight: number;
  /** Null when there is no prior snapshot to compare against. */
  readonly previousScore: number | null;
  readonly explanation: string;
  readonly inputs: readonly Evidence[];
  /** False when the category was excluded and its weight redistributed. */
  readonly measured: boolean;
}

export interface HealthScore {
  readonly score: number;
  readonly previousScore: number | null;
  readonly delta: number | null;
  readonly grade: 'excellent' | 'good' | 'fair' | 'poor';
  readonly categories: readonly HealthCategory[];
  readonly methodology: string;
  readonly computedAt: string;
}

// ---------------------------------------------------------------------------
// Analysis output - what a full run produces
// ---------------------------------------------------------------------------

export type RunMode = 'initial' | 'weekly';

export interface MetricDelta {
  readonly current: number;
  readonly previous: number | null;
  readonly delta: number | null;
  /** Percentage change, or null when there is no comparable prior value. */
  readonly deltaPct: number | null;
}

export interface PerformanceSummary {
  readonly clicks: MetricDelta;
  readonly impressions: MetricDelta;
  readonly ctr: MetricDelta;
  readonly position: MetricDelta;
  readonly sessions?: MetricDelta;
  readonly engagementRate?: MetricDelta;
  readonly conversions?: MetricDelta;
  readonly revenue?: MetricDelta;
  readonly currency?: string;
}

export interface ChangeItem {
  readonly label: string;
  readonly detail: string;
  readonly url?: string;
  readonly query?: string;
  readonly metric: string;
  readonly current: number;
  readonly previous: number;
  readonly delta: number;
  readonly state: ChangeState;
}

export interface ChangeSummary {
  readonly wins: readonly ChangeItem[];
  readonly losses: readonly ChangeItem[];
  readonly newOpportunities: readonly Opportunity[];
  readonly resolvedIssues: readonly ChangeItem[];
  readonly overdue: readonly ChangeItem[];
}

export interface SuspiciousLink {
  readonly domain: string;
  readonly signals: readonly string[];
  /** Multi-signal confidence. A low authority score alone never qualifies. */
  readonly confidence: 'low' | 'medium' | 'high';
  readonly recommendation: string;
}

export interface BacklinkAnalysis {
  readonly provider: string;
  readonly referringDomains: MetricDelta;
  readonly totalBacklinks: MetricDelta;
  readonly newDomains: readonly string[];
  readonly lostDomains: readonly string[];
  readonly brokenBacklinks: readonly BacklinkRecord[];
  readonly suspicious: readonly SuspiciousLink[];
  readonly outreachTargets: readonly OutreachTarget[];
}

export interface AnalysisResult {
  readonly siteId: string;
  readonly siteUrl: string;
  readonly mode: RunMode;
  readonly window: ComparisonWindow;
  readonly generatedAt: string;
  readonly health: HealthScore;
  readonly performance: PerformanceSummary;
  readonly opportunities: readonly Opportunity[];
  readonly clusters: readonly TopicCluster[];
  readonly technicalIssues: readonly TechnicalIssue[];
  readonly internalLinks: readonly InternalLinkRecommendation[];
  readonly backlinks?: BacklinkAnalysis;
  readonly calendar: readonly CalendarEntry[];
  readonly changes: ChangeSummary;
  readonly topPriorities: readonly Opportunity[];
  readonly capabilities: CapabilityReport;
}

// ---------------------------------------------------------------------------
// Historical state
// ---------------------------------------------------------------------------

export interface QuerySnapshotRecord extends SearchMetrics {
  readonly query: string;
  readonly topPage?: string;
}

export interface PageSnapshotRecord extends SearchMetrics {
  readonly page: string;
  readonly sessions?: number;
  readonly conversions?: number;
  readonly revenue?: number;
}

/** An immutable record of one run, written once and never mutated. */
export interface Snapshot {
  readonly id: string;
  readonly siteId: string;
  readonly mode: RunMode;
  readonly capturedAt: string;
  readonly window: ComparisonWindow;
  readonly totals: SearchMetrics;
  readonly analyticsTotals?: AnalyticsTotals;
  readonly health: HealthScore;
  /** Trimmed to the top N by impressions to bound file growth. */
  readonly queries: readonly QuerySnapshotRecord[];
  readonly pages: readonly PageSnapshotRecord[];
  readonly opportunityIds: readonly string[];
  readonly technicalIssueIds: readonly string[];
  readonly openTicketIds: readonly string[];
}
