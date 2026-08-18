---
name: weekly-report
description: Use for the weekly SEO report, what happened last week, performance summary, wins and losses, week-over-week comparison, or when the scheduled Monday SEO run executes.
---

# Weekly SEO report

One question: **what happened last week, and what should we do next?**

## Running it

```bash
seo-consultant audit --weekly
```

This compares the last complete Monday-Sunday week against the week before it.
Whole weeks matter — comparing a partial week to a full one manufactures a
traffic collapse that is not real. Search Console data also lags roughly three
days, which the date logic already accounts for.

To re-render the report without re-collecting:

```bash
seo-consultant report --stdout
```

## Structure

The report is deliberately ordered so a reader who stops after the first screen
still gets the most valuable part:

1. Health score and period
2. **Top 3 priorities** — with evidence and the shippable fix
3. Performance table
4. Wins / losses / new opportunities / resolved / overdue
5. Content plan changes
6. Technical, internal linking, backlinks
7. How the health score was calculated
8. What this report does not cover

## Things to get right

**Average position down is good.** 12.4 to 8.1 is an improvement. The report
handles the arrow direction; make sure your prose agrees.

**Only report movement that clears the noise floor.** Search Console jitters
constantly. A query with 12 impressions swinging 300% is not a story. The
thresholds (100+ impressions, 1.5+ position change, 10+ clicks and 15%) exist
so that "wins" and "losses" mean what a human would agree they mean.

**Say what changed, not just what is.** "Clicks are 9,340" is a metric.
"Clicks rose 12% to 9,340, driven by `/blog/best-running-shoes` moving from
position 14 to 9" is a report.

**Resolved and overdue matter more than they look.** They are the evidence that
this system remembers. Lead with them when there is anything there — "the
canonical issue from three weeks ago is fixed" is exactly what a client wants
to hear from a consultant.

## When there is no history

The first run has nothing to compare against. Say so plainly rather than
showing empty change sections, and set the expectation that next week's run is
where the comparison begins.

## Scheduled runs

When this runs unattended on a Monday, the report and dashboard are written to
the artifacts directory and the snapshot is stored. Summarise the top three
priorities and the health delta in your response, link the dashboard, and stop.
The user does not want the full report pasted into chat every week.
