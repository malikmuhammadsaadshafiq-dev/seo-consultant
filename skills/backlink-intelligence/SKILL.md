---
name: backlink-intelligence
description: Use for backlinks, referring domains, link building, broken backlinks, toxic or suspicious links, disavow decisions, or outreach targets.
---

# Backlink intelligence

This capability is **optional**. Search Console exposes only a limited links
report, and no third-party vendor is assumed. Two rules govern everything here.

## Rule 1 — Never fabricate link data

If no provider is connected, say exactly this and move on:

> Backlink analysis is unavailable — no backlink provider is connected. Connect
> Ahrefs, DataForSEO or Semrush in Composio to enable it. Everything else in
> this report is unaffected.

Do not estimate a domain rating, guess a referring-domain count, or reason from
"sites like this typically have...". A fabricated link profile is worse than
none, because it looks actionable.

## Rule 2 — Low authority is not toxicity

A low domain rating is not evidence of a bad link. Most legitimate small sites
have low DR, and disavowing them is actively harmful. Disavowing a good link is
a self-inflicted ranking loss that is hard to detect and slow to reverse.

A domain is flagged only when **several independent signals agree**:

- spam vocabulary in anchor text
- a sitewide footprint (many links, one or two identical anchors)
- a TLD common in link networks
- exact-match commercial anchors from a very low authority domain
- every link nofollow, so it passes nothing regardless

Two signals is the minimum to appear at all; four for `high` confidence. Always
show the confidence level and the specific signals, and always frame the
recommendation as review rather than automatic disavow:

> `example-network.xyz` — **medium confidence**. 34 links using only one anchor
> ("cheap running shoes"), on a TLD common in link networks. Worth opening the
> linking page yourself before deciding. I would not disavow on this evidence
> alone.

## Getting the data

```bash
seo-consultant backlinks
```

## What to prioritise

**Broken backlinks first.** These are links pointing at URLs that no longer
resolve — authority the site already earned and is currently throwing away. A
301 recovers it in minutes. This is nearly always the highest-ROI item in the
whole backlink section.

**Then outreach targets.** These are derived from the profile itself: domains
that already link once from a strong page. An existing relationship converts
far better than a cold pitch. No invented prospect list is offered, because
there is no observed data to support one.

## Link building advice

If the user asks how to get more links, ground the advice in what the data
shows — which pages already attract links, which competitors' referring domains
overlap, which content earned the profile it has. Avoid generic listicles of
tactics; they are not what this tool is for.
