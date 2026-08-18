# Decisions

Architectural and product decisions, with the reasoning and the alternatives
rejected. If you are about to change something structural, read the relevant
entry first — most of these look arbitrary until you know what they prevent.

Format: **what was decided**, *why*, and *what was rejected*. Newest last.

---

## D1. One shared data layer, not eight independent analyzers

**Decided:** All eight skills read one immutable `SeoDataset` and score through
one `assessPriority`. Skills are pure analysis functions over shared state.

**Why:** The obvious design — each skill queries the APIs it needs — fails
quietly. The keyword tool reports 38,421 impressions while the content tool
reports 37,900 because they requested slightly different ranges. The technical
auditor calls something "critical" on a scale unrelated to the content
planner's. The user cannot tell which number is right, so they stop trusting
all of them. Skills that read the same object *cannot* disagree.

**Rejected:** Per-skill data fetching (inconsistent numbers), a shared cache
layer (same problem, later), per-skill priority scales (incomparable top-3).

---

## D2. Canonical URL form owned by exactly one module

**Decided:** `src/core/urls.ts` reduces every URL to path-only, leading slash,
no trailing slash, no query, no fragment. Everything normalizes to it.

**Why:** The GSC↔GA4 join is the highest-value operation in the product and the
easiest to get silently wrong. GSC reports absolute URLs, GA4 reports paths,
crawlers report whatever the server served. Without one form the join produces
*zero matches while looking entirely plausible* — every downstream insight would
be confidently wrong.

**Note:** Path case is deliberately preserved. Folding it would merge genuinely
distinct pages on case-sensitive servers.

---

## D3. Zero runtime dependencies

**Decided:** No runtime deps. Node's `fetch`, `crypto`, `fs` only. Hand-rolled
arg parser, HTML extraction, SVG charts.

**Why:** This runs unattended, on a schedule, against a user's analytics
credentials. Every dependency is a supply-chain surface and an install-time
failure mode in exactly the position where you least want one.

**Cost accepted:** ~100 lines of arg parser, regex HTML extraction instead of a
DOM parser (fixed, well-defined extraction set — acceptable), inline SVG charts
instead of a charting library (also required by D6).

---

## D4. Two collection modes sharing one set of normalizers

**Decided:** API mode (CLI → Composio REST, needs a key) and MCP mode (Claude
calls Composio tools, pipes raw JSON to `seo-consultant ingest`, no key). Both
call the *same* `normalizeSearchAnalytics` / `normalizeRunReport`.

**Why:** A scheduled run has no conversation from which to make MCP calls, so
automation needs its own credential. But requiring a key just to try the tool
is a bad first-run experience. Sharing the normalizers means the two modes
cannot drift apart.

---

## D5. Composio tool slugs resolved at runtime, not hardcoded

**Decided:** Try known candidates → fall back to live catalog search by keyword
→ cache to disk. `doctor --refresh-tools` clears the cache.

**Why:** Composio's catalog is versioned independently of this plugin. A
hardcoded slug renamed upstream fails at 8am Monday with an opaque 404.

**Vindicated 2026-08-18:** First contact with a live account showed the
first-choice slug was wrong in *all four* Google operations. Discovery would
have recovered; the slugs are now corrected at source anyway. See
`integrations.md`.

---

## D6. Dashboard is a single self-contained file

**Decided:** No CDN, no build step, no network calls of any kind. Inline CSS,
inline SVG, inline JS. A test fails the build if any external reference appears.

**Why:** Two properties worth protecting mechanically — it opens from disk on a
plane, and it is safe to email to a client. Both die the moment one CDN `<script>`
sneaks in, and that regression is invisible in review.

---

## D7. Content calendar is reconciled, not regenerated

**Decided:** Each run re-examines existing entries. Human-set statuses
(`IN_PROGRESS`, `PUBLISHED`, `COMPLETED`) are never overwritten by automation.

**Why:** A calendar that only grows is a calendar nobody opens. Within two
months a naive append-only design produces 180 "high priority" ideas and total
disengagement. The retirement path — keyword now ranks top 10 → `MONITORING`,
with the improvement recorded as the reason — is the single most trust-building
behaviour in the product.

---

## D8. Priority factors are omitted when unmeasurable, not scored zero

**Decided:** If GA4 is not connected, revenue simply is not a factor and the
remaining weights renormalize.

**Why:** Scoring an unmeasurable factor as zero systematically punishes every
site without GA4. That is an artefact of the tooling, not a fact about the site.

---

## D9. Severity from traffic at risk, issues grouped by type

**Decided:** Technical issues group by *type*, not URL. Severity scales with the
organic traffic flowing through affected URLs.

**Why:** "Missing meta description on 34 pages" is one ticket, not thirty-four.
And the same missing H1 is critical on a page with 4,000 clicks and cosmetic on
one with none. Any crawler can emit 400 findings; that is a denial-of-service
attack on the reader's attention.

---

## D10. Scheduling delegates to the host

**Decided:** `seo-consultant schedule` records cadence and prints the command +
cron expression. Claude Code's own routines create the actual recurring job.

**Why:** The host already provides a scheduler. A second one would be
infrastructure to build, secure, debug and maintain for no benefit.

---

## D11. Multi-tenancy in the model from commit one

**Decided:** `Workspace → Sites → Properties`, even though onboarding configures
a single site.

**Why:** Retrofitting multi-tenancy onto a one-user-one-site schema means
rewriting the entire state layer. An agency running this for thirty clients is
the obvious next step, not a hypothetical.

---

## D12. Analysis output must be byte-deterministic

**Decided:** Timestamps come from the run (`now`), never from `Date.now()` deep
in a scorer.

**Why:** Two things break otherwise: snapshots stop being comparable, and the CI
check that regenerates committed examples fails on every run regardless of
whether anything changed. Found because the health score stamped itself from the
wall clock. See `lessons.md` L6.

---

## D13. Secrets live in the OS keychain, never in files this repo writes

**Decided:** `plugin.json` declares credential options `sensitive: true`. Claude
Code stores them in the keychain and exposes them as `CLAUDE_PLUGIN_OPTION_*`.
`redact()` filters every log line, error and artifact. `.env` is local-dev only
and gitignored.

**Why:** There is no code path where a credential can reach a report, dashboard,
snapshot, or the content calendar. That is a property worth being able to state
plainly rather than hope for.
