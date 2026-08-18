---
name: page-two-opportunities
description: Use when finding keywords ranking on page 2 (positions 11-20), CTR gaps, striking-distance keywords, or when the user asks which keywords are closest to ranking better. Also for generating the on-page fix - title, H1, meta description, missing sections.
---

# Page-2 keyword opportunities

Positions 11-20 are the highest-leverage real estate in SEO. Google has already
judged the page relevant enough to rank; the gap to page 1 is usually an
on-page edit rather than a new content programme.

The second detector is the **CTR gap**: queries already ranking well that earn
far fewer clicks than their position should produce. Those need no ranking
change at all — only a better title and description — which makes them the
cheapest traffic available.

## Getting the data

```bash
seo-consultant opportunities --limit 20
```

For the full ranked set with modeled impact:

```bash
seo-consultant opportunities --json --limit 50
```

If no analysis exists yet, run `seo-consultant audit` first.

## How the ranking works

Opportunities are scored by the shared prioritization engine, not by
impressions alone. The factors, in weight order: opportunity size, ranking
proximity, commercial intent, revenue value, conversion value, severity, and
implementation effort. Each opportunity carries a `rationale` explaining which
factors drove its score — quote that when the user asks "why is this first?"

Ranking proximity peaks around positions 11-15 deliberately. A keyword at
position 45 has demand but no realistic path to page 1 from an edit, and
promising otherwise wastes the user's week.

## Reading the numbers correctly

- **Impressions are observed.** They come straight from Search Console.
- **Projected click gain is modeled.** It applies a position-to-CTR curve to
  the query's own impressions. Always label it: "modeled at +1,180
  clicks/month", never "will bring 1,180 clicks".
- **Revenue projections require GA4** and use the page's own revenue per
  session where available, falling back to the site average. If GA4 is not
  connected, there are no revenue figures — do not invent them.

## Presenting an opportunity

Give the user the page, the evidence, and the fix:

> **`/blog/best-running-shoes` — "best running shoes" at position 12.4**
>
> 38,421 impressions, 1,102 clicks, 2.87% CTR. The page converts at 3.1%, so
> reaching position 6 is modeled at +1,180 clicks and +$2,400/month.
>
> The fix: the page has no section addressing "best running shoes for
> beginners" (4,200 impressions, position 19) or "running shoe sizing"
> (2,800 impressions, position 22) — both queries it already ranks for.

Then offer the drafted title, H1, meta description and section headings.

## Sharpening the drafted copy

The CLI drafts on-page copy mechanically from real query data. Before the user
ships it:

- Put the primary keyword early in the title; stay under ~60 characters.
- Keep the meta description under ~155 characters and give a reason to click.
- Read two or three of the site's existing titles and match their voice.
- Never change which keyword is targeted — that came from data. Your edit is
  language, not strategy.

## A caution

Do not recommend creating a new page for a keyword an existing page already
ranks for. That produces two pages competing for one query and usually makes
things worse. The right action is always to improve the page that already
ranks. The content calendar enforces this distinction; keep it in your prose
too.
