# Architecture

<img src="../assets/svg/architecture.svg" alt="Architecture: Claude Code drives the plugin, which collects through Composio into one normalized data layer, compares against historical state, scores everything with a single prioritization engine, and renders actions, a report and a dashboard." width="100%">

The shape of this system follows from one decision: **eight skills, one brain.**

The obvious way to build an SEO tool with eight capabilities is eight
independent analyzers, each querying the APIs it needs. That fails in a
specific, quiet way. The keyword tool reports 38,421 impressions while the
content tool reports 37,900 because they requested different date ranges. The
technical auditor calls an issue "critical" on a scale unrelated to the one the
content planner uses. The user cannot tell which number is right, so they stop
trusting all of them.

So there is exactly one data layer, one prioritization engine, and one health
score. Skills are analysis functions over a shared, immutable dataset. They
_cannot_ disagree, because they are reading the same object.

## Layers

### 1. Interface — `commands/`, `skills/`, `src/cli/`

Claude Code invokes slash commands, which load skills, which call the
`seo-consultant` CLI. The CLI does deterministic computation; the skill supplies
judgement and conversation.

The split matters. Arithmetic done in a prompt is arithmetic that drifts between
runs, cannot be tested, and cannot be audited. Arithmetic done in TypeScript is
none of those things. Conversely, copywriting done by a template reads like a
template — so the CLI drafts grounded copy and the skill instructs Claude to
sharpen it.

### 2. Collection — `src/integrations/`

Composio owns authentication. This project never sees a Google token.

Two collection modes exist, sharing the same normalizers:

| Mode    | How it works                                                               | Needs an API key | Used for              |
| ------- | -------------------------------------------------------------------------- | ---------------- | --------------------- |
| **API** | The CLI calls Composio over HTTP                                           | Yes              | Scheduled Monday runs |
| **MCP** | Claude calls Composio MCP tools, pipes raw JSON to `seo-consultant ingest` | No               | Interactive use       |

An unattended run has no conversation from which to make MCP calls, which is
why the scheduled path needs its own credential. Interactive use does not.

**Tool slugs are resolved at runtime, not hardcoded.** Composio's catalog is
versioned independently of this plugin; a slug that is renamed upstream would
otherwise fail at 8am on a Monday with an opaque 404. Instead, known candidates
are tried first, then the live catalog is searched by keyword, and the result is
cached to disk. See `src/integrations/tool-registry.ts`.

### 3. Normalization — `src/data/`

Everything becomes one model, and every value carries `Provenance` recording its
source, its confidence, and the assumptions behind it.

The critical operation is the **URL canonical form**. Search Console reports
absolute URLs, GA4 reports paths, crawlers report whatever the server served.
Without one canonical form, the join between rankings and revenue silently
produces zero matches while looking entirely plausible. The whole product would
be wrong, confidently. `src/core/urls.ts` reduces every form to
`/path/without/trailing/slash`, and everything upstream normalizes to it.

That join is what turns "this keyword ranks 12th" into "this keyword ranks 12th
on a page that converts at 3.1% and earns $18 per session, so page one is worth
about $2,400/month".

### 4. Historical state — `src/state/`

This is the difference between a report and a consultant.

```
$SEO_HOME/
  workspace.json           sites, properties, settings, schedule
  tools.json               cached Composio slug resolutions
  sites/<siteId>/
    snapshots/<period>.json  immutable weekly records
    calendar.json            the living content plan
    ledger.json              open items with first-seen dates
    artifacts/               dashboard, reports, exports
```

Snapshots are written once and never mutated. The ledger tracks when each
finding was first seen, which is what makes "resolved" and "overdue" real rather
than rhetorical. Writes are atomic — temp file then rename — because a Monday
run interrupted mid-write must never leave half a content plan.

### 5. Intelligence — `src/intelligence/`, `src/scoring/`

Eight analyses over the shared dataset, all scored by `assessPriority`.

The engine takes weighted factors — opportunity size, ranking proximity,
commercial intent, revenue, conversion rate, severity, effort — and keeps every
one of them on the result. `rationale` is generated _from_ the factors that
actually moved the score, so the explanation cannot drift from the computation.

Factors that do not apply are omitted and the weights renormalized, rather than
scored as zero. Scoring an unmeasurable factor as zero would systematically
punish every site without GA4 — an artefact of the tooling, not a fact about
the site.

### 6. Output — `src/reporting/`, `src/dashboard/`

The report, the dashboard, the calendar CSV and the tickets all render the same
`AnalysisResult`. That is why they agree.

The dashboard is a single self-contained HTML file: no CDN, no build step, no
network calls. A test fails the build if any external reference appears in the
output, because "opens on a plane" and "safe to email to a client" are both
properties worth protecting mechanically.

## Capability degradation

Nobody connects every provider. Before each run the system asks what it can
actually do, and each analysis declares what it needs.

| Capability     | Required | Without it                                                          |
| -------------- | -------- | ------------------------------------------------------------------- |
| Search Console | **Yes**  | Nothing runs — there is no SEO analysis without search data         |
| GA4            | No       | No traffic, conversion or revenue weighting                         |
| Crawler        | No       | No technical audit or internal linking (built-in, so rarely absent) |
| Backlinks      | No       | Backlink section reports itself unavailable                         |
| Performance    | No       | Core Web Vitals excluded from the health score                      |

A missing optional provider disables exactly one skill. It never breaks the
weekly workflow, and it never produces a silent gap — the report names what is
missing and how to enable it.

## Multi-tenancy

The model is `Workspace → Sites → Properties` from the first commit, even though
onboarding configures one site. Retrofitting multi-tenancy onto a
one-user-one-site schema means rewriting the state layer, and an agency running
this for thirty clients is the obvious next step rather than a hypothetical one.

## The weekly loop

<img src="../assets/svg/weekly-loop.svg" alt="The weekly loop: collect, compare against history, re-prioritize, reconcile the plan, then report and save state for next Monday." width="100%">

Each Monday: collect the last complete week, compare against the stored
snapshot, recalculate priorities, reconcile the content calendar, regenerate the
report and dashboard, and write the new snapshot.

Note the second step. The system does not regenerate everything blindly — it
determines what _changed_, which is the only reason the output is worth reading
every week rather than once.

## Why zero runtime dependencies

The package has no runtime dependencies. Node's `fetch`, `crypto` and `fs` cover
everything needed, and the HTML parsing is a fixed, well-defined extraction set
rather than general DOM work.

This is a tool that runs unattended on a schedule against a user's analytics
credentials. Every dependency is a supply-chain surface and an install-time
failure mode. The cost of writing a small argument parser is one afternoon; the
cost of a compromised transitive dependency in this position is considerably
higher.

## Further reading

- [Data integrity](data-integrity.md) — the rules that make the numbers trustworthy
- [Configuration](configuration.md) — settings, workspace layout, secrets
- [Scheduling](scheduling.md) — the Monday routine
