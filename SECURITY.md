# Security policy

## Reporting a vulnerability

Please report security issues privately through
[GitHub Security Advisories](https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/security/advisories/new)
rather than opening a public issue. We aim to acknowledge within three working
days.

Please do not include real credentials or customer data in a report. A redacted
reproduction is always sufficient.

## How this project handles your data

This plugin is designed so that there is very little to compromise.

### Credentials are never stored by this code

Google OAuth is handled entirely by Composio. This project never sees, requests
or stores a Google access token, refresh token or client secret.

The single credential this project does handle is your Composio API key, and it
is only needed for unattended scheduled runs. It is:

- declared `sensitive` in `.claude-plugin/plugin.json`, so Claude Code stores
  it in your OS keychain rather than in `settings.json`
- read from the environment at runtime and never written to disk
- passed through `redact()` before any log line, error message or report is
  emitted — see `src/core/config.ts`

There is no code path that writes a credential into a report, a dashboard, a
snapshot or the content calendar.

### Your SEO data stays on your machine

Search Console and GA4 data is fetched, analyzed locally, and written to your
workspace directory. Nothing is uploaded anywhere. The generated dashboard is a
static file with no network calls of any kind — verified by a test that fails
if any external reference appears in the output.

Workspace state lives in Claude Code's per-plugin data directory by default, or
wherever you point `SEO_HOME`. It contains your search data, so treat that
directory with the same care as any analytics export.

### What is committed to this repository

Nothing derived from a real site. Every example under `examples/` is generated
by the real pipeline from the synthetic fixture in `src/examples/fixture.ts`,
for a fictional retailer.

`.gitignore` excludes `.env`, credential files, and local workspace state. CI
runs a secret scan on every push and weekly on a schedule, and
`npm run validate:plugin` runs the same scan locally.

### Crawling

The built-in crawler identifies itself honestly, fetches and honours
`robots.txt` including `Crawl-delay`, limits concurrency, and obeys a hard page
cap. It only crawls the site you configure.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |
