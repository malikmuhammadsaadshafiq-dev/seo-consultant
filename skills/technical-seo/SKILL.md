---
name: technical-seo
description: Use for technical SEO audits, crawl issues, redirect chains, canonical problems, broken links, indexing issues, missing titles or H1s, orphan pages, thin content, Core Web Vitals, or generating developer tickets for SEO fixes.
---

# Technical SEO audit

Any crawler can emit four hundred findings. That is a denial-of-service attack
on the reader's attention, not an audit. Three rules keep this useful:

1. **Issues are grouped by type, not by URL.** "Missing meta description on 34
   pages" is one ticket, not thirty-four.
2. **Severity follows traffic at risk.** The same missing H1 is critical on a
   page with 4,000 clicks and cosmetic on one with none.
3. **Every issue ships a developer ticket** with acceptance criteria, so the
   output is work that can be assigned.

## Getting the data

```bash
seo-consultant technical --limit 20
```

Full tickets are written to `developer-tickets.md` in the artifacts directory,
formatted to paste straight into Jira, Linear or GitHub.

## What is detected

Redirect chains and loops, broken internal links, missing/mismatched/
non-indexable canonicals, noindex on pages with traffic, missing/duplicate/
badly-sized titles, missing and duplicate H1s, missing and duplicate meta
descriptions, orphan-like pages, mixed http/https internal links, thin content
with impressions, and pages failing Core Web Vitals.

## Presenting issues

Lead with impact, not the issue name:

> **Critical — 17 high-traffic URLs point their canonical at a different page.**
>
> Those URLs carry 4,210 organic clicks. A cross-canonical tells Google to
> index something else, so these pages will drop out of results while still
> being crawled — traffic disappears with no visible error.
>
> Ticket `SEO-A3F91C` is ready, with acceptance criteria.

Never list every issue unprompted. Show critical and high, say how many
medium/low exist, and point at the dashboard.

## Honest limits

- **Orphan pages are "orphan-like".** The crawl is bounded, so a page might be
  linked from somewhere not reached. Say that rather than overclaiming.
- **Lab vs field data.** Core Web Vitals from CrUX (field) is what Google
  assesses; a Lighthouse run (lab) is a simulation. The provenance says which.
- **The crawl may be truncated** at the page limit on large sites. If so, say
  the audit covers the top N pages by traffic, not the whole site.
- **No crawl means no technical audit.** Do not substitute guesses from Search
  Console data alone.

## Verifying a fix

When the user says they have fixed something, re-run the audit. An issue that
no longer appears is automatically marked resolved in the ledger and shows up
in the next report's "Resolved" section. Do not just take their word for it in
the report — let the data confirm it.
