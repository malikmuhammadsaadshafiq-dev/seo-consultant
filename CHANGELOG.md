# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
