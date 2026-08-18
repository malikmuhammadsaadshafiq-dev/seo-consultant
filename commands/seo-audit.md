---
name: seo-audit
description: Run a full SEO audit - collects Search Console and GA4 data, crawls the site, analyzes everything, and generates the dashboard, report and content calendar.
---

Run a complete SEO analysis using the `seo-consultant` skill.

Choose the mode:

- First run, or the user wants a deep look: `seo-consultant audit`
  (90 days vs the prior 90)
- Routine weekly check: `seo-consultant audit --weekly`
- Custom window: `seo-consultant audit --days 28` or
  `seo-consultant audit --start 2025-01-01 --end 2025-01-31`
- Quick read without the crawl: add `--fast`

A full run may take a few minutes because it crawls the site and measures Core
Web Vitals. Tell the user that before starting rather than leaving them
watching a silent terminal.

When it finishes, report:

1. The health score and its change
2. The top three priorities, with evidence and the shippable fix
3. What changed since last week, if there is history
4. Where the dashboard and report were written

Keep it tight. The detail is in the artifacts.

Arguments: $ARGUMENTS
