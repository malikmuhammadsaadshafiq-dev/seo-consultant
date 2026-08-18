---
name: content-clusters
description: Use for topic clusters, hub-and-spoke content mapping, pillar pages, content gap analysis, keyword cannibalization, or when the user asks how their content should be organised or what topics they are missing.
---

# Content clusters and cannibalization

Clusters here are built from the site's **own** Search Console queries, not from
a keyword tool's view of the market. That distinction is the point: a generic
tool tells you what the world searches for, while this tells you what Google
already associates with this site — which is where incremental effort compounds.

## Getting the data

```bash
seo-consultant clusters --limit 10
```

## How clusters are built

The algorithm is deliberately simple and explainable, because "why is this
query in that cluster?" is a question people ask:

1. Every token is scored by the impressions of the queries containing it.
2. The strongest tokens become candidate pillars.
3. Each query attaches to its best-matching pillar.
4. Queries sharing a modifier become a spoke — one sub-topic, one page.
5. A spoke with real demand and no page that ranks for it is a **gap**.

## Presenting a cluster

Use the tree shape — it communicates structure faster than a table:

> **Running shoes** — 84,200 impressions, average position 14.2
>
> ```text
> RUNNING SHOES  ->  /guides/running-shoes  (hub)
> |-- Best Running Shoes          18.4K impr   pos 12.4   /blog/best-running-shoes
> |-- Running Shoes for Beginners  6.2K impr   pos 15.1   /blog/beginners-guide
> |-- Running Shoes for Flat Feet 12.4K impr   pos 18.0   [no page]
> +-- Trail Running Shoes          4.1K impr   pos 22.3   [no page]
> ```
>
> Two gaps, both with real demand and no page that owns them.

Flag gaps visually. They are the actionable part.

## Cannibalization

Two URLs appearing for one query is normal and usually harmless — Google picks
one. It only matters when **both** have meaningful impressions **and** neither
ranks well, which suggests the split is the cause. The detector applies that
bar; do not lower it in conversation by calling every duplicate a problem.

When it is real, the recommendation names which page should win — chosen by
clicks, weighted by revenue where GA4 is connected — and what to do with the
others:

> "running shoe reviews" is split across three URLs, none above position 11.
> Consolidate on `/blog/running-shoe-reviews` (412 clicks, position 11.2), fold
> the unique content from the other two in, and 301 them to it.

## Turning gaps into work

Gaps become CREATE entries in the content calendar automatically. Do not
separately advise the user to write them — point at the calendar, which already
has the brief, the supporting keywords, the internal link targets and a date.
