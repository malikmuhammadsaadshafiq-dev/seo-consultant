---
name: content-calendar
description: Use for the content calendar, editorial planning, what to write or update next, content priorities, or updating the status of a content item. Also when the user asks what content work is queued or what was published.
---

# The dynamic content calendar

This calendar is **reconciled, not regenerated**. Every run re-examines each
existing entry against fresh data instead of appending new ideas forever. That
is what stops it becoming 180 stale "high priority" items nobody opens.

## Getting the data

```bash
seo-consultant calendar
seo-consultant calendar --all --limit 100
```

## What happens to an entry each run

| Situation                                            | Result                                          |
| ---------------------------------------------------- | ----------------------------------------------- |
| Still a real opportunity                             | Priority and reason refreshed, status kept      |
| The keyword now ranks in the top 10                  | Moved to `MONITORING`, dropped from the queue   |
| The opportunity disappeared from the data            | `DEPRIORITIZED`, with the reason recorded       |
| A human set it `IN_PROGRESS`/`PUBLISHED`/`COMPLETED` | Never overwritten; performance measured instead |

**Human-set statuses are sacred.** Once someone marks an entry in progress or
published, no automated pass changes it. The system may add history and measure
results, but the status belongs to the person.

## Actions

- `CREATE` — real demand, no page owns it. The only case where new content is right.
- `UPDATE` — a page already ranks; improve it. Never publish a competitor to your own page.
- `MERGE` — several URLs split one query's signals.
- `ADD_INTERNAL_LINKS` — the page is fine, it needs authority routed to it.
- `WAIT` / `DEPRIORITIZE` — retired, with the reason attached.

## Updating status

When the user says they have started or shipped something:

```bash
seo-consultant calendar status a1b2c3d4 IN_PROGRESS
seo-consultant calendar status a1b2c3d4 PUBLISHED --reason "Shipped 12 March"
```

Ids are shown truncated in the listing; a suffix match works. Once an entry is
`PUBLISHED`, later runs measure its actual lift against the baseline captured
when it was created — so encourage the user to mark things published. That is
what makes the "did this work?" question answerable.

## Presenting the calendar

Lead with what is queued now, not the whole backlog:

> **This week:** 2 updates, 1 new piece.
>
> 1. **UPDATE** `/blog/best-running-shoes` — "best running shoes", position
>    12.4, 38.4K impressions. Due 12 March.
> 2. **CREATE** "Running shoes for flat feet" — 12.4K impressions, no page
>    owns it. Due 15 March.
>
> **Removed this run:** "Trail running shoes" moved to monitoring — it now
> ranks 8th, so new content is no longer the right investment.

Always show what was removed. That is the proof the calendar reacts to data,
and it is the fastest way to earn the user's trust in it.

## Exports

Each run writes `content-calendar.csv` to the artifacts directory for teams
that plan in a spreadsheet, and `content-briefs.md` with full outlines.
