---
name: seo-dashboard
description: Use for the SEO dashboard, the HTML report, visualising SEO data, the health score breakdown, or when the user wants to see or share their SEO performance visually.
---

# The SEO dashboard

A single self-contained HTML file: no CDN, no build step, no network access
required. It opens from disk and is safe to email to a client.

## Generating it

```bash
seo-consultant dashboard
seo-consultant dashboard --out ./seo-dashboard.html
```

This re-renders from the stored analysis without touching any provider, so it
is fast and free. To refresh the underlying data, run `seo-consultant audit`
first.

## What it contains

**Overview** — health gauge with per-category breakdown, KPI cards with
sparklines, and the impression distribution by ranking band.

**Do this next** — the top three priorities, each with evidence and an
expandable panel containing the actual fix (title, H1, meta description, or a
developer ticket with acceptance criteria).

**Trends** — search performance and health score over every stored run, plus
wins, losses, resolved and overdue.

**Opportunities / Content / Technical / Links / Clusters / Backlinks** —
filterable tables and expandable detail.

**Not covered** — every unavailable capability, named with its fix.

## Interaction

- Theme toggle (follows the OS by default, choice persisted)
- Search and priority filters on every table
- Click any paste-ready block to copy it
- Print button expands all panels first, so PDF exports are complete

It degrades gracefully: with JavaScript disabled everything is still readable,
because only these three behaviours use script.

## Health score transparency

The score is never a black box. Each category shows its score, its weight, and
one sentence explaining the basis. Categories whose data source is not
connected are marked unmeasured and their weight is redistributed — so a site
without GA4 is scored on what is known about it rather than penalised for what
is missing.

If the user asks why the score is what it is, read the category explanations
back rather than speculating.

## Sharing it

The file is fully self-contained, so it can be emailed, committed, or hosted
anywhere. It carries `noindex, nofollow` so an accidentally-public copy will
not be indexed.

Point at the file path rather than pasting the HTML into chat.

## Empty and error states

Every section has a real empty state. If the dashboard shows "no technical
issues detected", that is a genuine finding from a completed crawl — not a
failure. If a capability is missing, the section says so explicitly instead of
rendering placeholder numbers. Never invent figures to fill a section.
