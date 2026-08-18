# Initial SEO Audit — Stride Labs

**Period:** Mar 3 – Mar 9, 2025  
**Compared against:** Feb 24 – Mar 2, 2025  
**SEO Health:** 62/100 (fair, first measurement)

## Top priorities

### 1. "best running shoes" is on page 2 at position 12.4

38.4K impressions are already reaching this page. Moving from position 12.4 to page 1 is modeled at +2K clicks/month.

**Priority:** HIGH · **Effort:** medium

**Evidence**

- Average position: **12.4**
- Impressions: **38.4K**
- Clicks: **1.1K**
- CTR: **2.87%**
- Modeled monthly clicks if it reaches position 6: **+2K** _(modeled)_
- Organic sessions on this page: **1.2K**
- Modeled monthly revenue: **7.2K USD** _(modeled)_

**Why this ranks here:** Scored 90.2/100, driven by 38.4K impressions in the period, ranking 12.4 on page 2, one step from page 1 and modeled 7.2K incremental monthly revenue.

**Ship this**

- **URL:** `/blog/best-running-shoes`
- **Current title:** The Best Running Shoes of 2025: Our Complete Guide to Every Category and Terrain
- **New title:** Best Running Shoes: Tested & Compared (2026)
- **New H1:** Best Running Shoes
- **New meta description:** Compare the best options for best running shoes, including best running shoes 2025. Updated with real data.
- **Sections to add:** Best Running Shoes 2025 · Running Shoes for Flat Feet · Top Rated Running Shoes · Best Running Shoes Flat Feet
- **Content gaps to close:**
  - "running shoes for flat feet" — 12.4K impressions, position 18.2, not addressed by the current heading structure
  - "top rated running shoes" — 9.1K impressions, position 14.8, not addressed by the current heading structure
  - "best running shoes flat feet" — 6.8K impressions, position 17.9, not addressed by the current heading structure
  - "flat feet running shoes support" — 5.2K impressions, position 19.4, not addressed by the current heading structure
  - "running shoe size guide" — 4.2K impressions, position 24.1, not addressed by the current heading structure
- **Internal links to add:**
  - `/products/running-shoes` with anchor "running shoes" — running shoes generated 18.4K USD from organic traffic in this period.
  - `/products/trail-runners` with anchor "trail runners" — trail runners generated 3.4K USD from organic traffic in this period.
- **CTA:** Add a prominent CTA above the fold linking to /products/running-shoes, and repeat it after the comparison section.

### 2. 3 orphan-like pages with search impressions

Pages with no internal links receive no link equity from the rest of the site and are crawled less often, so they rank below their potential.

**Priority:** HIGH · **Effort:** medium

**Evidence**

- /blog/running-shoe-reviews: **7.4K impressions, no internal links found**
- /reviews: **2.6K impressions, no internal links found**
- /blog/shoe-care: **3.8K impressions, no internal links found**

**Why this ranks here:** Pages with no internal links receive no link equity from the rest of the site and are crawled less often, so they rank below their potential.

**Developer ticket `SEO-B79D8B`**

- **Problem:** These pages earn search impressions but the crawl found no internal links pointing at them.
- **Expected:** Every page that should rank has at least three contextual internal links pointing at it.
- **Effort:** medium
- **Acceptance criteria:**
  - [ ] Each affected page has at least three internal links from topically related pages.
  - [ ] Anchor text is descriptive and varied rather than exact-match repeated.
  - [ ] A re-crawl confirms the links are present in the rendered HTML.

### 3. "running shoes for beginners" ranks 4.2 but earns only 0.71% CTR

At position 4.2 this query should earn about 6.74%. Closing the gap is worth roughly +3.3K clicks/month with no ranking change — only the title and description need to improve.

**Priority:** HIGH · **Effort:** trivial

**Evidence**

- Average position: **4.2**
- Actual CTR: **0.71%**
- Expected CTR at this position: **6.74%** _(modeled)_
- Impressions: **12.8K**
- Modeled monthly clicks recovered: **+3.3K** _(modeled)_

**Why this ranks here:** Scored 71.7/100, driven by 12.8K impressions in the period, modeled 8.9K incremental monthly revenue and informational intent.

**Ship this**

- **URL:** `/blog/beginners-guide`
- **Current title:** Running Shoes for Beginners
- **New title:** Running Shoes for Beginners: A Practical Guide
- **New H1:** Running Shoes for Beginners
- **New meta description:** Everything you need to know about running shoes for beginners, including beginner running shoes guide. Clear, practical answers.
- **Sections to add:** Beginner Running Shoes Guide · Do Running Shoes Matter
- **Content gaps to close:**
  - "beginner running shoes guide" — 4.1K impressions, position 5.1, not addressed by the current heading structure
  - "do running shoes matter" — 41 impressions, position 32.1, not addressed by the current heading structure
- **Internal links to add:**
  - `/products/running-shoes` with anchor "running shoes" — running shoes generated 18.4K USD from organic traffic in this period.
  - `/products/trail-runners` with anchor "trail runners" — trail runners generated 3.4K USD from organic traffic in this period.
- **CTA:** Close with a soft, contextual CTA to /products/running-shoes once the question has been fully answered.

## Performance

| Metric           | Current | Previous |   Change |
| ---------------- | ------: | -------: | -------: |
| Organic clicks   |   4,824 |    4,246 | ▲ +13.6% |
| Impressions      | 161,036 |  141,713 | ▲ +13.6% |
| CTR              |      3% |       3% |     · 0% |
| Average position |    12.3 |     12.3 |     · 0% |
| Organic sessions |   4,182 |    3,680 | ▲ +13.6% |
| Engagement rate  |     57% |      57% |  · -0.1% |
| Conversions      |     183 |      162 |   ▲ +13% |
| Revenue          | $30,055 |  $26,449 | ▲ +13.6% |

## Wins

Nothing improved materially this period.

## Content plan

14 queued · 0 in progress · 0 shipped · 0 monitoring · 0 deprioritized

| Action | Topic                              | Primary keyword              | Priority | Due        | Why                                                                                                                    |
| ------ | ---------------------------------- | ---------------------------- | -------- | ---------- | ---------------------------------------------------------------------------------------------------------------------- |
| UPDATE | Best Running Shoes                 | best running shoes           | high     | 2025-03-11 | 38.4K impressions are already reaching this page. Moving from position 12.4 to page 1 is modeled at +2K clicks/month.  |
| UPDATE | Best Running Shoes 2025            | best running shoes 2025      | high     | 2025-03-14 | 14.2K impressions are already reaching this page. Moving from position 13.1 to page 1 is modeled at +730 clicks/month. |
| MERGE  | Consolidate "running shoe reviews" | running shoe reviews         | high     | 2025-03-18 | 3 URLs compete for this query, splitting its signals. Consolidate on /blog/running-shoe-reviews (88 clicks, position … |
| CREATE | Top Rated Running Shoes            | top rated running shoes      | high     | 2025-03-21 | 9.1K impressions in this period with no page that owns the topic. A general page ranks at position 14.8 for these que… |
| UPDATE | Best Trail Running Shoes           | best trail running shoes     | high     | 2025-03-25 | 6.2K impressions are already reaching this page. Moving from position 11.8 to page 1 is modeled at +421 clicks/month.  |
| UPDATE | Running Shoe Reviews               | running shoe reviews         | high     | 2025-03-28 | 7.4K impressions are already reaching this page. Moving from position 11.2 to page 1 is modeled at +923 clicks/month.  |
| UPDATE | Top Rated Running Shoes            | top rated running shoes      | high     | 2025-04-01 | 9.1K impressions are already reaching this page. Moving from position 14.8 to page 1 is modeled at +708 clicks/month.  |
| UPDATE | Best Running Shoes Flat Feet       | best running shoes flat feet | high     | 2025-04-04 | 6.8K impressions are already reaching this page. Moving from position 17.9 to page 1 is modeled at +1.1K clicks/month. |

## Technical SEO

0 critical · 2 high · 5 medium · 3 low

### 3 orphan-like pages with search impressions

**Severity:** high · **Clicks at risk:** 260 · **Ticket:** `SEO-B79D8B`

Pages with no internal links receive no link equity from the rest of the site and are crawled less often, so they rank below their potential.

**Fix:** Add contextual internal links from related, well-linked pages. See the internal linking recommendations for specific source pages and anchors.

**Affected:** 3 URLs — `/blog/running-shoe-reviews`, `/reviews`, `/blog/shoe-care`

### 1 page points their canonical at a different URL

**Severity:** high · **Clicks at risk:** 127 · **Ticket:** `SEO-3F9C54`

A cross-canonical tells Google to index a different URL instead. If unintended, the page is removed from search results while still being crawled — traffic disappears with no visible error.

**Fix:** Confirm each cross-canonical is deliberate. Where it is not, change it to a self-referencing canonical.

**Affected:** 1 URL — `https://stridelabs.example/blog/beginners-guide`

## Internal linking

| From                         | To                           | Anchor                         | Why                                                                                                                                                                                                                                             |
| ---------------------------- | ---------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/blog/running-shoe-reviews` | `/blog/trail-running-guide`  | trail running shoes            | running shoe reviews and trail running guide share 33% of their ranking vocabulary, so the link is contextually natural. The target earned 1.3K USD from organic traffic this period. The target has only 1 inbound internal link.              |
| `/reviews`                   | `/blog/trail-running-guide`  | trail running shoes waterproof | reviews and trail running guide share 33% of their ranking vocabulary, so the link is contextually natural. The target earned 1.3K USD from organic traffic this period. The target has only 1 inbound internal link.                           |
| `/blog/running-shoe-reviews` | `/blog/beginners-guide`      | running shoes for beginners    | running shoe reviews and beginners guide share 33% of their ranking vocabulary, so the link is contextually natural. The target earned 380 USD from organic traffic this period. The target has only 2 inbound internal links.                  |
| `/blog/trail-running-guide`  | `/blog/beginners-guide`      | beginner running shoes guide   | trail running guide and beginners guide share 25% of their ranking vocabulary, so the link is contextually natural. The target earned 380 USD from organic traffic this period. The target has only 2 inbound internal links.                   |
| `/reviews`                   | `/blog/beginners-guide`      | do running shoes matter        | reviews and beginners guide share 33% of their ranking vocabulary, so the link is contextually natural. The target earned 380 USD from organic traffic this period. The target has only 2 inbound internal links.                               |
| `/blog/trail-running-guide`  | `/blog/running-shoe-reviews` | running shoe reviews           | trail running guide and running shoe reviews share 33% of their ranking vocabulary, so the link is contextually natural. The target earned 210 USD from organic traffic this period. The target currently has no internal links pointing at it. |

## How the health score was calculated

| Category           | Score | Weight | Change | Basis                                                                                                     |
| ------------------ | ----: | -----: | -----: | --------------------------------------------------------------------------------------------------------- |
| Technical SEO      |    74 |    24% |      — | 10 technical issues detected (0 critical, 2 high), weighted by the organic traffic each one puts at risk. |
| Content            |    62 |    22% |      — | 3 unserved topic gaps, 1 cannibalization conflict, 2 thin pages.                                          |
| Organic visibility |    35 |    24% |      — | 22% of impressions rank on page 1, 78% on page 2.                                                         |
| Click-through rate |    86 |    17% |      — | Pages earn 115% of the clicks their positions should produce. 2 pages are materially under-performing.    |
| Internal linking   |    58 |    13% |      — | 4 orphan-like pages, and 1 of 2 commercial pages have fewer than 3 internal links pointing at them.       |
| Page performance   |     — |      — |      — | Not measured — no page performance data was collected.                                                    |

_Each category is scored 0-100 from observed data, then combined using the weights shown. Categories that cannot be measured (because a data source is not connected) are excluded, and their weight is redistributed proportionally across the remaining categories, so the score always reflects what is actually known about this site rather than what is missing._

## Not covered by this report

- **Backlink analysis** — Not connected in this fixture. Connect the provider.
- **Performance data** — Not connected in this fixture. Connect the provider.

## Appendix — all opportunities

| Priority | Score | Type             | Title                                                             | Modeled monthly clicks |
| -------- | ----: | ---------------- | ----------------------------------------------------------------- | ---------------------: |
| high     |    90 | page-two-keyword | "best running shoes" is on page 2 at position 12.4                |                    +2K |
| high     |    90 | page-two-keyword | "best running shoes 2025" is on page 2 at position 13.1           |                   +730 |
| high     |    88 | page-two-keyword | "best trail running shoes" is on page 2 at position 11.8          |                   +421 |
| high     |    87 | page-two-keyword | "running shoe reviews" is on page 2 at position 11.2              |                   +923 |
| high     |    86 | page-two-keyword | "top rated running shoes" is on page 2 at position 14.8           |                   +708 |
| high     |    77 | page-two-keyword | "best running shoes flat feet" is on page 2 at position 17.9      |                  +1.1K |
| high     |    72 | page-two-keyword | "running shoes for flat feet" is on page 2 at position 18.2       |                  +1.9K |
| high     |    72 | ctr-gap          | "running shoes for beginners" ranks 4.2 but earns only 0.71% CTR  |                  +3.3K |
| medium   |    69 | ctr-gap          | "beginner running shoes guide" ranks 5.1 but earns only 0.83% CTR |                   +763 |
| medium   |    67 | page-two-keyword | "flat feet running shoes support" is on page 2 at position 19.4   |                   +837 |

---

_Generated 2025-03-10 08:00 UTC by [SEO Consultant](https://github.com/seo-consultant/seo-consultant)._

_Figures marked **modeled** are projections from documented formulas, not measurements. Everything else is reported directly by Search Console or GA4._
