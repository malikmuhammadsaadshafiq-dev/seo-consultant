# Integrations — verified external facts

Hard-won facts about Composio, Search Console and GA4 that are **expensive to
rediscover** and impossible to infer from documentation alone.

Everything marked ✅ was measured against a live account. Everything marked ❓ is
still assumption. Do not silently promote ❓ to ✅.

---

## Composio: two separate things called "connecting"

Both are required, they fail differently, and conflating them costs hours.

|                            | What it does                               | Where configured                                                       | Failure symptom                                                   |
| -------------------------- | ------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| **Composio ↔ Google**      | Brokers OAuth, holds the Google connection | Composio dashboard, or an auth link from `COMPOSIO_MANAGE_CONNECTIONS` | `has_active_connection: false`; tools exist but refuse to execute |
| **Claude Code ↔ Composio** | Exposes Composio's tools to Claude         | claude.ai connector settings, or `claude mcp add`                      | No Composio tools in the tool list at all                         |

---

## Composio MCP is a _meta_ interface ✅

Verified 2026-08-18. Composio's MCP server does **not** expose
`GOOGLESEARCHCONSOLE_*` tools directly. It exposes seven meta-tools:

```
COMPOSIO_SEARCH_TOOLS        discover tools + get an execution plan + connection status
COMPOSIO_GET_TOOL_SCHEMAS    full input schemas by slug
COMPOSIO_MANAGE_CONNECTIONS  add / list / rename / remove connections
COMPOSIO_MULTI_EXECUTE_TOOL  execute up to 50 tools in parallel
COMPOSIO_WAIT_FOR_CONNECTIONS  poll until a connection goes Active
COMPOSIO_REMOTE_BASH_TOOL      remote sandbox
COMPOSIO_REMOTE_WORKBENCH      remote sandbox for large payloads
```

**Workflow:** `SEARCH_TOOLS` → (if needed) `MANAGE_CONNECTIONS` →
`WAIT_FOR_CONNECTIONS` → `MULTI_EXECUTE_TOOL`.

`SEARCH_TOOLS` returns a `session.id` that **must** be passed to every
subsequent meta-tool call.

**Consequence for this project:** MCP mode cannot call Google tools directly. It
goes through `MULTI_EXECUTE_TOOL` with a `tool_slug`, then the raw response is
saved and fed to `seo-consultant ingest`.

**Namespace warning:** the server registers under an opaque UUID
(`mcp__3e5adb87-…__COMPOSIO_*`). Searching tool _names_ for "composio" finds
nothing. See `lessons.md` L1.

---

## Verified tool slugs ✅

Measured 2026-08-18. These are now the first candidate in
`src/integrations/tool-registry.ts`.

| Operation              | Correct slug                                   | Previous wrong guess                         |
| ---------------------- | ---------------------------------------------- | -------------------------------------------- |
| List GSC properties    | `GOOGLE_SEARCH_CONSOLE_LIST_SITES`             | `GOOGLESEARCHCONSOLE_LIST_SITES`             |
| Search analytics       | `GOOGLE_SEARCH_CONSOLE_SEARCH_ANALYTICS_QUERY` | `GOOGLESEARCHCONSOLE_QUERY_SEARCH_ANALYTICS` |
| URL inspection         | `GOOGLE_SEARCH_CONSOLE_INSPECT_URL`            | `GOOGLESEARCHCONSOLE_INSPECT_URL`            |
| List sitemaps          | `GOOGLE_SEARCH_CONSOLE_LIST_SITEMAPS`          | `GOOGLESEARCHCONSOLE_LIST_SITEMAPS`          |
| GA4 report             | `GOOGLE_ANALYTICS_RUN_REPORT`                  | `GOOGLEANALYTICS_RUN_REPORT`                 |
| GA4 property discovery | `GOOGLE_ANALYTICS_LIST_ACCOUNT_SUMMARIES`      | `GOOGLEANALYTICS_LIST_PROPERTIES`            |

**Pattern:** underscores between words — `GOOGLE_SEARCH_CONSOLE_`, not
`GOOGLESEARCHCONSOLE_`. The first guess was wrong in every case.

**GA4 has no list-properties action.** Property summaries come from
`LIST_ACCOUNT_SUMMARIES`. There is also `GOOGLE_ANALYTICS_GET_PROPERTY` for a
single property.

**Toolkit slugs** (for connection checks): `google_search_console`,
`google_analytics` — underscored, lowercase.

---

## Composio REST API ✅

- Base URL: `https://backend.composio.dev/api/v3` — **verified current**
- Auth header: `x-api-key: <key>` — verified; Composio parses and looks up the key
- `/api/v1/*` returns **410 Gone**: _"This endpoint is no longer available.
  Please upgrade to v3 APIs."_
- Invalid key response:
  ```json
  {
    "error": {
      "message": "Invalid API key: ck_**XXXX",
      "code": 801,
      "slug": "APIKey_InvalidAPIKey",
      "status": 401,
      "request_id": "..."
    }
  }
  ```
  It masks and echoes the key, which confirms transmission. `request_id` is
  useful for Composio support.

**Credential-first test** — run before debugging any plumbing:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H "x-api-key: $K" \
  "https://backend.composio.dev/api/v3/toolkits?limit=1"
```

---

## Connection lifecycle ✅

`COMPOSIO_MANAGE_CONNECTIONS` with `action: "add"` returns a `redirect_url` the
**user** opens; it expires in **10 minutes**. Statuses observed:

```
initiated → initializing → ACTIVE
```

`initializing` means the OAuth consent has not been completed. Never execute a
toolkit's tools before `ACTIVE`.

---

## Search Console behaviours to respect

| Fact                               | Consequence                                                                                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Data lags 2–3 days                 | Every window offset by `GSC_LAG_DAYS = 3`; use `data_state: 'final'`                                      |
| `ctr` is a 0–1 ratio               | Never average row CTR — recompute `total_clicks / total_impressions`                                      |
| Position is impression-weighted    | Never take a plain mean of positions                                                                      |
| Long-tail queries are withheld     | **Site totals come from the `page` dimension, not `query`** — summing queries understates traffic by 30%+ |
| `rows` may be absent on success    | Null-check before iterating; missing rows is valid no-data                                                |
| `keys` is positional               | Order matches the requested `dimensions` array                                                            |
| `row_limit` max 25,000             | Paginate with `start_row`; stop when returned rows < limit                                                |
| Property string must match exactly | `sc-domain:` prefix, protocol and trailing slash all matter                                               |
| ~16 month retention                | Older ranges return zero rows, not an error                                                               |

---

## GA4 behaviours to respect

| Fact                                      | Consequence                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `conversions` → `keyEvents` (2024 rename) | Properties reject the _other_ name; try both, degrade per-metric                     |
| `metricValues[].value` are **strings**    | Cast using `metricHeaders[].type`                                                    |
| `averageEngagementTime` is **not valid**  | Use `userEngagementDuration` or `averageSessionDuration`                             |
| `conversionRate` is **not valid**         | Use `sessionConversionRate` / `userConversionRate`                                   |
| `exits` does not exist in GA4             | —                                                                                    |
| `rowCount: 0` can be a legitimate success | Verify property/dates/filters before treating as error                               |
| Dimension/metric compatibility is strict  | `GOOGLE_ANALYTICS_CHECK_COMPATIBILITY` pre-validates; 400 INVALID_ARGUMENT otherwise |
| Landing-page values can be empty strings  | Treat as a real bucket, not a bug                                                    |
| Max 9 dimensions, 10 metrics              | Batch capped at 5 report definitions                                                 |
| Data API ≠ Admin API                      | `RUN_REPORT` is reporting; `LIST_ACCOUNT_SUMMARIES` is discovery                     |

---

## What GSC and GA4 **cannot** give you ✅

Verified 2026-08-18 by asking Composio directly. Worth recording because both
gaps look like they should be closeable with Google data, and neither is.

### Backlinks — not available from the Search Console API

Search Console has a **Links report in the web UI**, but the API has no links
endpoint. The complete GSC API surface is: `sites`, `sitemaps`,
`searchanalytics`, `urlInspection`. That's it.

Composio confirms it: asked for "external backlinks and top linking sites from
Google Search Console", it returned `GOOGLE_SEARCH_CONSOLE_LIST_SITES` (not a
links tool) and then fell straight through to third parties —
`DATAFORSEO_GET_BACKLINKS_SUMMARY_LIVE`,
`AHREFS_GET_SITE_EXPLORER_LINKED_ANCHORS_EXTERNAL`. The GSC toolkit exposes no
links action because the API has none.

**Options, cheapest first:**

1. **Manual CSV export** from the GSC Links report → ingest. Free, real Google
   data, no provider. Not yet built — see the roadmap note below.
2. DataForSEO (cheapest paid), Ahrefs, or Semrush via Composio.

Do **not** attempt to synthesise a link profile from crawl or search data. See
`conventions.md` rule 1.

### Core Web Vitals — available, but not from GA4 or the GSC API

- **GA4 has no Core Web Vitals metrics.** It has engagement
  (`userEngagementDuration`, `averageSessionDuration`), which measures something
  else entirely. CWV only appears in GA4 if the site owner has instrumented the
  `web-vitals` JS library as custom events — never assume that.
- **GSC's Core Web Vitals report is UI-only**, same as Links.
- The real APIs are **PageSpeed Insights** (lab + CrUX field data) and the
  **CrUX API**. Both are Google, neither belongs to the GSC/GA4 toolkits.

**This project already uses PageSpeed Insights directly** — free, no key
required at the volumes used, no Composio connection. Composio's own suggestions
here were GTmetrix / Interzoid / StatusCake, all of which need paid accounts, so
the current design is strictly better.

**Consequence:** `performance` is marked an optional capability but in practice
needs no setup at all. Backlinks is the only capability that genuinely requires
a third-party account.

---

## Still unverified ❓

Do not claim these work until measured:

- An end-to-end audit against real Search Console data
- GA4 `RUN_REPORT` against a live property (metric-degradation path untested)
- Backlink toolkits (Ahrefs / DataForSEO / Semrush) — slugs are guesses
- Firecrawl slugs — guesses; the built-in crawler is the default anyway
- Whether `sc-domain:` properties behave identically to URL-prefix ones here

---

## Platform notes

- **Composio CLI does not run on Windows.** Its installer hard-errors on
  `MINGW64`/`MSYS`/`CYGWIN` and directs to WSL. The CLI is not needed by this
  project — only the API key or the MCP connector.
- There is **no Composio CLI on npm**. `composio` is an unrelated UI package;
  `@composio/cli` 404s; `composio-core` is the legacy JS SDK.
