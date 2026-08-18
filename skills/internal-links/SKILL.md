---
name: internal-links
description: Use for internal linking, link architecture, orphan pages, routing authority to commercial or money pages, anchor text recommendations, or when the user asks which pages should link to which.
---

# Internal linking engine

The job is to route authority from pages that earn attention to pages that earn
money, in a way an editor would actually accept.

## Getting the data

```bash
seo-consultant links --limit 20
```

## How relevance is established

A link is proposed only when the source page already ranks for queries that
overlap what the target page ranks for. That shared query footprint is Google's
own evidence the two pages are topically related — which makes the link
contextual by construction rather than by hope.

Three constraints keep the output shippable:

- **Anchors vary.** Repeating one exact-match phrase across thirty pages is a
  recognisable footprint and reads badly to humans.
- **Existing links are never re-proposed.** The crawl knows what already exists.
- **Each source page is capped**, so no page becomes a link farm.

## Presenting recommendations

Group by target — the user is trying to strengthen a page, not scatter links:

> **`/products/trail-runners` has no internal links pointing at it** despite
> generating $3,400 from organic traffic this period.
>
> Three natural sources, all sharing ranking vocabulary with it:
>
> 1. `/blog/trail-running-guide` (28% vocabulary overlap, 1,240 clicks)
>    with anchor "trail running shoes", in the gear section
> 2. `/blog/best-running-shoes` (19% overlap, 1,102 clicks)
>    with anchor "off-road options", where terrain is discussed

Always give the placement, not just the pair. "Add a link" is not actionable;
"in the gear section, where you list what to buy" is.

## What not to do

- Do not recommend footer or sidebar links. They carry far less weight and the
  engine deliberately does not propose them.
- Do not stuff exact-match anchors. Varied, descriptive anchors are both safer
  and better for readers.
- Do not link pages that are not genuinely related just to boost a metric.

## Orphan pages

Pages with impressions and zero inbound internal links are the highest-value
fix here: they earn traffic despite receiving no authority from the site. They
appear both in this analysis and in the technical audit, since the fix is
editorial but the cause is architectural.
