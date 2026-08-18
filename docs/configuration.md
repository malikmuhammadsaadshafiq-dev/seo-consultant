# Configuration

## Connecting Composio

This is the only setup step that is genuinely required, and it happens outside
the plugin — so nothing the CLI checks can confirm it for you.

```bash
claude mcp add --transport http composio https://connect.composio.dev/mcp --headers "X-API-Key:<your-composio-api-key>"
```

Get the key at <https://composio.dev>, restart Claude Code, then approve the
Google authorization link Composio returns the first time a Google tool runs.
Approve **both** Search Console and Analytics; approving one leaves half the
analysis unavailable, and the resulting report will quietly be missing traffic
and revenue rather than telling you why.

Composio holds the Google connection, which is why this project never sees a
Google token, a client secret, a callback URL, or a refresh cycle.

Run `seo-consultant setup` at any point for the full checklist and what is left
to do.

### Do I need the Composio API key setting too?

Only for unattended runs. The MCP connector above covers everything you do
interactively. See "Why the API key is optional" below.

## Settings

When installed as a Claude Code plugin, configure it through the plugin
settings UI. Values are declared in `.claude-plugin/plugin.json`.

| Setting                 | Required                | Purpose                                                                         |
| ----------------------- | ----------------------- | ------------------------------------------------------------------------------- |
| **Composio API key**    | Only for scheduled runs | Lets an unattended run collect data. Stored in your OS keychain.                |
| **Composio user ID**    | No                      | The Composio end-user that owns your Google connections. Defaults to `default`. |
| **Timezone**            | No                      | IANA timezone for week boundaries and scheduling. Defaults to `Asia/Karachi`.   |
| **PageSpeed API key**   | No                      | Raises the Core Web Vitals quota. Works without one at the volumes used here.   |
| **Workspace directory** | No                      | Where state and artifacts live. Defaults to the plugin data directory.          |

### Why the API key is optional

Interactive runs do not need one. Claude calls the Composio MCP tools directly
in conversation, and `seo-consultant ingest` normalizes the raw output through
exactly the same code path that API mode uses.

A _scheduled_ run is different: there is no conversation, so nothing can make
MCP calls on its behalf. That path needs its own credential.

### How secrets are handled

Settings marked `sensitive` are stored by Claude Code in your OS keychain — not
in `settings.json`, not in this repository, not on disk in plaintext. They reach
the CLI as `CLAUDE_PLUGIN_OPTION_*` environment variables.

Every log line, error message and generated artifact passes through `redact()`
in `src/core/config.ts` first, so a credential appearing in an upstream error
cannot reach a terminal, a report, or a screenshot.

## Environment variables

For local development, or when running the CLI outside Claude Code:

```bash
COMPOSIO_API_KEY=          # required for headless collection
COMPOSIO_USER_ID=default
COMPOSIO_BASE_URL=         # only for self-hosted or regional deployments
SEO_HOME=                  # workspace root
SEO_TIMEZONE=Asia/Karachi
SEO_HTTP_TIMEOUT_MS=45000
SEO_HTTP_RETRIES=3
SEO_DEBUG=0
PAGESPEED_API_KEY=
```

Copy `.env.example` to `.env` — it is gitignored — and export it in your shell.
Plugin settings take precedence over plain environment variables.

## Workspace layout

```
$SEO_HOME/
  workspace.json                   sites, properties, settings, schedule
  tools.json                       cached Composio tool-slug resolutions
  sites/<siteId>/
    snapshots/<start>_<end>.json   immutable weekly records
    calendar.json                  the persistent content plan
    ledger.json                    open items with first-seen dates
    artifacts/
      dashboard.html
      report-<date>.md
      content-calendar.csv
      opportunities.csv
      developer-tickets.md
      content-briefs.md
      analysis.json
```

Resolution order for `SEO_HOME`: explicit setting, then Claude Code's per-plugin
data directory (which survives plugin updates), then `~/.seo-consultant`.

**This directory contains your search data.** Treat it like any analytics
export. It is excluded from git by `.gitignore`.

## Per-site settings

Set at connect time:

```bash
seo-consultant connect \
  --gsc "sc-domain:example.com" \
  --ga4 493827163 \
  --site-url https://example.com \
  --name "Example" \
  --commercial-paths "/products/*,/pricing" \
  --backlink-provider ahrefs
```

`--commercial-paths` marks which URLs are money pages. The system infers this
from URL shape by default, but an explicit pattern always wins — worth setting
if your commercial pages do not live under obvious paths.

## Multiple sites

The workspace model supports many sites from the start.

```bash
seo-consultant connect --gsc "sc-domain:client-a.com" --id client-a
seo-consultant connect --gsc "sc-domain:client-b.com" --id client-b

seo-consultant audit --weekly --site client-a
seo-consultant status --site client-b
```

Each site keeps its own snapshots, calendar, ledger and artifacts.

## Tuning

In `workspace.json` under `settings`:

| Setting            | Default | Effect                                             |
| ------------------ | ------- | -------------------------------------------------- |
| `maxCrawlPages`    | 200     | Crawl budget. Higher is more thorough and slower.  |
| `minImpressions`   | 50      | Floor for a query to be considered an opportunity. |
| `backlinkProvider` | unset   | Vendor slug when a backlink provider is connected. |

Raise `minImpressions` on a high-traffic site to cut noise; lower it on a small
site that would otherwise surface nothing.

## Troubleshooting

```bash
seo-consultant doctor                   # diagnose setup
seo-consultant doctor --refresh-tools   # re-discover Composio tool slugs
seo-consultant audit --debug            # verbose logging, credentials redacted
```

**A provider call started failing with 404.** Composio's tool catalog changed.
`doctor --refresh-tools` clears the cached slug resolutions and rediscovers them.

**"The connection has expired."** Google invalidated the refresh token — usually
a revoked grant or a password change. Run `/seo-connect` to re-authorize.

**The crawl fails but everything else works.** A WAF is likely blocking the
crawler. Allowlist the `SeoConsultantBot` user agent, or connect Firecrawl for
JavaScript-rendered sites. Technical and internal-link analysis are skipped;
nothing else is affected.
