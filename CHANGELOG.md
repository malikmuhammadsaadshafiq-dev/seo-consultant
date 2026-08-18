# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.1] — 2026-08-18

### Fixed

- **A scheduled weekly run could never find its own workspace.**
  `seo-consultant schedule` printed a bare `seo-consultant audit --weekly`
  with no pinned `SEO_HOME`. An interactive session resolves its workspace
  through `CLAUDE_PLUGIN_DATA`, which a cron entry or Task Scheduler action
  never has, so the scheduled job silently fell back to a different, empty
  `~/.seo-consultant` and failed with "no site configured" every week. The
  printed command now pins `SEO_HOME` explicitly, in both a POSIX form (cron,
  launchd) and a Windows form (Task Scheduler).
- **Docs and the assisting skill pointed at the wrong scheduler.** They told
  Claude to create the recurring job with "Claude Code's own scheduling
  capability" — in practice a cloud routine, whose sandbox is fresh and empty
  on every fire. That silently discards this plugin's entire reason for
  existing: week-over-week comparison, resolved/overdue tracking, a calendar
  that reconciles instead of regenerating. Local scheduling (cron / Task
  Scheduler) is now the documented path, since it runs on the same machine as
  the workspace it reads and writes.

[1.1.1]: https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/releases/tag/v1.1.1

## [1.1.0] — 2026-08-18

### Added

- **`seo-consultant setup` / `/seo-setup`.** A six-step onboarding survey that
  replaces every "connect Composio and stop" dead end with the actual command
  to run: the exact `claude mcp add` invocation, the Composio signup link, and
  what to do with the Google authorization link Composio returns. Steps the
  CLI cannot observe — whether Composio is connected, whether Google is
  authorized — are shown as unknown rather than guessed, since claiming a
  connection that was never verified is the same class of mistake as inventing
  a search volume.

### Fixed

- **Credential redaction ate its own setup instructions.** `redact()` matched
  the `<your-composio-api-key>` placeholder in the setup survey as if it were a
  real secret, turning the one command a new user needs to copy into
  `***REDACTED***`. A bracketed placeholder is now left alone; anything else
  still redacts exactly as before.

[1.1.0]: https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/releases/tag/v1.1.0

## [1.0.1] — 2026-08-18

### Fixed

- **Composio toolkit slugs.** The concatenated spellings (`googlesearchconsole`,
  `googleanalytics`) match no toolkit. Composio publishes the underscored forms,
  so catalog discovery matched nothing and the connection check reported a
  connected provider as unavailable.
- **GA4 property discovery, which could never succeed.** `accountSummaries.list`
  is the only Admin API call that enumerates properties, but the operation spec
  excluded any slug containing `summary` — disqualifying the one tool that does
  the job. It also nests properties one level below the account, so reading the
  outer array surfaced `accountSummaries/1` as a property id.
- **Crawler User-Agent** pointed at a placeholder repository, so a site owner
  looking the bot up in their logs found nothing. Same for the report footer and
  the crash handler's bug-report link.
- **`--version` is read from `package.json`** instead of a hardcoded constant
  that drifts on every release.

### Changed

- **`dist/` is now committed.** A git-based install — the web app, an unattended
  run, or anyone adding the marketplace — clones the repo and runs no build
  step, so the launcher previously exited 70. CI fails on a stale build.

[1.0.1]: https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/releases/tag/v1.0.1

## [1.0.0] — 2026-08-18

First release.

### Added

- **Unified SEO data layer.** Search Console, GA4, crawl, backlink and
  performance data normalized into one model, joined on a canonical URL form so
  rankings, traffic and revenue describe the same pages.
- **Historical state.** Weekly snapshots, an open-item ledger, and change
  detection across runs — new, improved, declining, unchanged, resolved and
  overdue.
- **One prioritization engine** shared by every skill, with per-factor weights
  and a generated rationale, so rankings are comparable and auditable.
- **Transparent SEO health score** (0–100) across six categories, with weight
  redistributed away from data sources that are not connected.
- **Eight analysis skills**: page-2 keyword opportunities and CTR gaps, topic
  clusters and cannibalization, the dynamic content calendar, technical audit,
  internal linking, backlink intelligence, the weekly report, and the dashboard.
- **Persistent content calendar** that is reconciled rather than regenerated:
  entries retire when a keyword starts ranking, deprioritize when demand
  disappears, and human-set statuses are never overwritten.
- **Self-contained HTML dashboard** with no external requests, light and dark
  themes, filterable tables, click-to-copy fixes and print support.
- **Two collection modes.** API mode for unattended scheduled runs, and MCP mode
  for interactive use with no API key, both sharing the same normalizers.
- **Built-in crawler** that honours `robots.txt`, so technical SEO works
  without a paid provider.
- **Runtime Composio tool-slug discovery** with a persisted cache, so a
  provider rename does not break a scheduled run.
- 11 slash commands, 9 skills, and a cross-platform CLI.
- 200+ tests covering analysis, state transitions, provider normalization,
  dashboard self-containment and output escaping.

[1.0.0]: https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant/releases/tag/v1.0.0
