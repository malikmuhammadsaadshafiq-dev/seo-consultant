# Data integrity

The single most damaging thing an SEO tool can do is state a number that is not
true. It is worse than saying nothing, because the user acts on it — and because
once they catch one invented figure, they correctly stop believing all the
others.

This document describes the mechanisms that prevent that, so you can verify them
rather than take them on faith.

## Confidence levels

Every value in the system carries a `Provenance` record with one of four
confidence levels:

| Level      | Meaning                                                      | Example                                          |
| ---------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `observed` | Reported directly by a provider API. Safe to quote verbatim. | 38,421 impressions                               |
| `derived`  | Deterministic arithmetic over observed values.               | CTR, week-over-week delta                        |
| `modeled`  | Output of a documented formula with stated assumptions.      | "+1,180 clicks/month if this reaches position 6" |
| `inferred` | A judgement call.                                            | Search intent classification, topic clustering   |

The distinction survives all the way to the output. In the report, modeled
figures are suffixed _(modeled)_. In the dashboard they carry a visible
`modeled` chip. A reader can always tell a measurement from a projection.

## What is never fabricated

There is no code path that produces any of these without a provider returning
them:

- rankings, impressions, clicks, CTR
- sessions, engagement, conversions, revenue
- backlinks, referring domains, domain ratings
- technical issues

When data is unavailable, the system says so and names the fix. It never
substitutes an estimate. The most visible case is backlinks: with no provider
connected, the section reads

> Backlink analysis unavailable. Connect an approved backlink data provider
> (Ahrefs, DataForSEO or Semrush) in Composio to enable it. Every other analysis
> in this report is unaffected.

There is deliberately no fallback that guesses a link profile from domain age or
traffic.

## The models, stated explicitly

Three things are modeled. Each is documented here because a projection you
cannot inspect is indistinguishable from a guess.

### Position-to-CTR curve

`expectedCtr(position)` in `src/data/insights.ts` maps an average position onto
an expected click-through rate, following the widely-replicated shape of
position-vs-CTR studies. Values are interpolated between whole positions and
decay slowly beyond position 20.

**Assumption:** the site's SERP features, branding and intent mix resemble the
average of those studies. For a strong brand this understates CTR; for a site
competing against rich results it overstates it.

**Used for:** projected click gain, and the CTR-gap detector.

### Projected click gain

```
gain = max(0, impressions x expectedCtr(targetPosition) - currentClicks)
monthly = gain x (30 / periodDays)
```

Grounded in the query's **own observed impressions**, not a third-party volume
estimate. That is the important property: the demand figure is real, and only
the conversion of demand into clicks is modeled.

**Assumption:** impressions stay roughly constant as position improves. In
practice they usually rise, so this is conservative.

### Projected revenue

```
revenue = projectedClicks x revenuePerSession
```

Uses the affected page's own revenue per organic session where GA4 provides it,
falling back to the site-wide average.

**Assumption:** additional visitors convert like existing ones. If GA4 is not
connected, no revenue figure is produced at all — not a zero, not a guess.

## The health score is not arbitrary

Every category is computed from observed data with a stated rule, carries the
evidence that produced it, and explains itself in a sentence. There is no
constant that says "start everyone at 70".

Two design details are worth calling out:

**Visibility is measured by impression distribution, not average position.**
Site-wide average position is a famously misleading number — one long tail of
position-80 queries drags it down while page-one rankings are unchanged. The
score instead asks what share of impressions sit in bands that actually earn
clicks.

**Unmeasured categories are excluded and their weight redistributed.** A site
without GA4 is scored on what is known about it, not penalised for what is
missing. The dashboard shows those categories as unmeasured rather than as zero.

## Noise thresholds

Search Console data jitters constantly. Without floors, every weekly report
would be an unreadable wall of meaningless movement, and a query with 12
impressions swinging 300% would outrank a genuine trend.

| Threshold                      | Value      | Why                                              |
| ------------------------------ | ---------- | ------------------------------------------------ |
| Minimum impressions to compare | 100        | Below this, percentage changes are noise         |
| Minimum position change        | 1.5        | Positions wobble daily by less than this         |
| Minimum click change           | 10 and 15% | Must clear both an absolute and a relative floor |

These are in `CHANGE_THRESHOLDS` in `src/state/history.ts`.

## Search Console latency

Search Console data is incomplete for roughly three days. Querying "yesterday"
returns partial rows that read as a traffic collapse.

Every reporting window this system produces is offset by `GSC_LAG_DAYS = 3`, and
weekly comparisons use whole Monday–Sunday weeks so a partial week is never
compared against a full one. Queries also request `dataState: 'final'`, which
excludes fresh unstable rows.

## Totals come from pages, not queries

Google withholds long-tail and anonymized queries. Summing the query slice
understates real traffic, sometimes by more than 30%.

Site totals are therefore computed from the **page** dimension, which includes
that traffic. This is why the site total will not equal the sum of the keyword
table, and that is correct rather than a bug.

## Honest limits, stated as limits

- **Orphan pages are "orphan-like".** The crawl is bounded, so a page might be
  linked from somewhere not reached.
- **Lab vs field performance data.** CrUX field data is what Google assesses;
  a Lighthouse run is a simulation. The provenance records which was used.
- **Truncated crawls** are reported as such rather than presented as complete.
- **Intent classification and clustering are heuristics.** They are labelled
  `inferred` and are explainable by construction — the clustering algorithm is
  deliberately simple so "why is this query in that cluster?" has an answer.

## How this is enforced

- `Provenance` is a required field on every record type, so a value cannot be
  added without declaring where it came from.
- Tests assert that observed and modeled evidence are labelled differently, and
  that the labels reach both the report and the dashboard.
- Tests assert that the backlink section reports unavailability rather than
  rendering zeros.
- The contributing guide makes "never invent a number" the first rule, and the
  PR template has a checkbox for it.
