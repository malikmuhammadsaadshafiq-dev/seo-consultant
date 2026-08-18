# Developer tickets

Generated from the SEO audit of https://stridelabs.example on 2025-03-17.
10 issues, ordered by traffic at risk.

---

## 1 page points their canonical at a different URL

**Ticket:** `SEO-3F9C54`  
**Severity:** high  
**Estimated effort:** medium  
**Affected URLs:** 1

### Problem

These pages declare a canonical URL that differs from their own address.

### Expected behaviour

Canonical tags point at the page itself, unless the page is genuinely a duplicate of another.

### Why this matters

A cross-canonical tells Google to index a different URL instead. If unintended, the page is removed from search results while still being crawled — traffic disappears with no visible error.

127 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/blog/beginners-guide` — canonical → /blog/best-running-shoes

### Acceptance criteria

- [ ] Every unintentional cross-canonical is replaced with a self-referencing canonical.
- [ ] Intentional cross-canonicals are documented with the reason.
- [ ] Affected URLs are re-inspected in Search Console and report the expected canonical.

### Affected URLs

- `https://stridelabs.example/blog/beginners-guide`

---

## 3 title tags are outside the 20-60 character range

**Ticket:** `SEO-AC2180`  
**Severity:** medium  
**Estimated effort:** trivial  
**Affected URLs:** 3

### Problem

Title tags are too long or too short to render well in search results.

### Expected behaviour

Titles are between 20 and 60 characters.

### Why this matters

Titles beyond ~60 characters are truncated in results, so the differentiating words are never seen. Very short titles waste the strongest on-page ranking signal.

3.6K organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/blog/best-running-shoes` — 80 characters
- `/blog/trail-running-guide` — 19 characters
- `/products/trail-runners` — 13 characters

### Acceptance criteria

- [ ] Every title is between 20 and 60 characters.
- [ ] The primary keyword appears in the first 40 characters.

### Affected URLs

- `https://stridelabs.example/blog/best-running-shoes`
- `https://stridelabs.example/blog/trail-running-guide`
- `https://stridelabs.example/products/trail-runners`

---

## 3 orphan-like pages with search impressions

**Ticket:** `SEO-B79D8B`  
**Severity:** medium  
**Estimated effort:** medium  
**Affected URLs:** 3

### Problem

These pages earn search impressions but the crawl found no internal links pointing at them.

### Expected behaviour

Every page that should rank has at least three contextual internal links pointing at it.

### Why this matters

Pages with no internal links receive no link equity from the rest of the site and are crawled less often, so they rank below their potential.

260 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/blog/running-shoe-reviews` — 7.4K impressions, no internal links found
- `/reviews` — 2.6K impressions, no internal links found
- `/blog/shoe-care` — 3.8K impressions, no internal links found

### Acceptance criteria

- [ ] Each affected page has at least three internal links from topically related pages.
- [ ] Anchor text is descriptive and varied rather than exact-match repeated.
- [ ] A re-crawl confirms the links are present in the rendered HTML.

### Affected URLs

- `/blog/running-shoe-reviews`
- `/reviews`
- `/blog/shoe-care`

---

## 1 duplicated title tag

**Ticket:** `SEO-9CEA44`  
**Severity:** medium  
**Estimated effort:** trivial  
**Affected URLs:** 2

### Problem

Multiple pages share an identical title tag.

### Expected behaviour

Every indexable page has a distinct title.

### Why this matters

Duplicate titles make pages look interchangeable to Google and suppress click-through, because the snippet does not describe the specific page.

114 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `"running shoe reviews"` — used on 2 pages

### Acceptance criteria

- [ ] No two indexable pages share a title tag.
- [ ] Each title reflects the specific content of its page.

### Affected URLs

- `https://stridelabs.example/blog/running-shoe-reviews`
- `https://stridelabs.example/reviews`

---

## 2 thin pages receiving search impressions

**Ticket:** `SEO-DB528B`  
**Severity:** medium  
**Estimated effort:** medium  
**Affected URLs:** 2

### Problem

Pages with fewer than 300 words are receiving meaningful search impressions.

### Expected behaviour

Pages targeting search traffic contain enough substance to fully answer the query.

### Why this matters

Pages with very little content rarely satisfy the query fully, which caps their ranking and invites a competitor to displace them.

114 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/blog/running-shoe-reviews` — 210 words, 7.4K impressions
- `/reviews` — 180 words, 2.6K impressions

### Acceptance criteria

- [ ] Each affected page either covers its topic substantively or is merged into a stronger page.
- [ ] Merged pages 301-redirect to their replacement.

### Affected URLs

- `https://stridelabs.example/blog/running-shoe-reviews`
- `https://stridelabs.example/reviews`

---

## 1 page has no canonical tag

**Ticket:** `SEO-647A96`  
**Severity:** medium  
**Estimated effort:** medium  
**Affected URLs:** 1

### Problem

These pages do not declare a canonical URL.

### Expected behaviour

Every indexable page includes a self-referencing <link rel="canonical"> with an absolute URL.

### Why this matters

Without a canonical, Google decides for itself which URL variant to index. Parameterised and duplicate URLs can then compete with the page they were meant to support.

26 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/reviews` — no rel=canonical found

### Acceptance criteria

- [ ] Every affected page returns a rel=canonical tag in the initial HTML response.
- [ ] The canonical URL is absolute and matches the page's own preferred URL.
- [ ] The canonical URL returns HTTP 200.

### Affected URLs

- `https://stridelabs.example/reviews`

---

## 1 broken internal link target

**Ticket:** `SEO-F3C787`  
**Severity:** medium  
**Estimated effort:** medium  
**Affected URLs:** 1

### Problem

Internal links point at URLs that return a 4xx or 5xx status.

### Expected behaviour

Every internal link resolves to a URL returning HTTP 200.

### Why this matters

Broken internal links waste crawl budget, strand link equity, and send users to error pages.

### Evidence

- `/blog/trail-gear-2024` — HTTP 404, linked from 1 page

### Acceptance criteria

- [ ] No internal link on the site points at a URL returning 4xx or 5xx.
- [ ] Links to moved content point at the new URL directly, not through a redirect.
- [ ] A re-crawl reports zero broken internal link targets.

### Affected URLs

- `/blog/trail-gear-2024`

---

## 2 pages with search impressions have no meta description

**Ticket:** `SEO-2CAAF6`  
**Severity:** low  
**Estimated effort:** trivial  
**Affected URLs:** 2

### Problem

Pages receiving search impressions have no meta description.

### Expected behaviour

Every page with search impressions has a unique 140-155 character description.

### Why this matters

Google falls back to scraping body text for the snippet, which reliably under-performs a written description on click-through.

122 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/reviews` — 2.6K impressions, no description
- `/products/trail-runners` — 2.2K impressions, no description

### Acceptance criteria

- [ ] Every affected page returns a non-empty meta description.
- [ ] Descriptions are between 120 and 158 characters.
- [ ] Descriptions are unique across the site.

### Affected URLs

- `https://stridelabs.example/reviews`
- `https://stridelabs.example/products/trail-runners`

---

## 1 page has multiple H1 elements

**Ticket:** `SEO-7F0647`  
**Severity:** low  
**Estimated effort:** medium  
**Affected URLs:** 1

### Problem

Pages contain more than one H1 element.

### Expected behaviour

Each page has exactly one H1.

### Why this matters

Multiple H1s dilute the page's topical signal and produce a confusing heading outline for screen readers.

88 organic clicks in the reporting period flow through the affected URLs.

### Evidence

- `/blog/running-shoe-reviews` — 2 H1 elements

### Acceptance criteria

- [ ] Every affected page renders exactly one <h1>.
- [ ] Demoted headings use the correct level for their position in the outline.

### Affected URLs

- `https://stridelabs.example/blog/running-shoe-reviews`

---

## Redirect chains of 2+ hops on 1 URL

**Ticket:** `SEO-EEE1A5`  
**Severity:** low  
**Estimated effort:** medium  
**Affected URLs:** 1

### Problem

These URLs pass through two or more redirects before reaching their destination.

### Expected behaviour

Each source URL redirects directly to its final destination in a single 301.

### Why this matters

Every extra hop loses link equity and adds latency. Google follows a limited number of hops before giving up.

### Evidence

- `https://stridelabs.example/blog/marathon-training` — 301 → /training/marathon 301 → /blog/marathon-training

### Acceptance criteria

- [ ] Every affected URL reaches its destination in exactly one redirect.
- [ ] All redirects use 301 (permanent) rather than 302, unless the move is genuinely temporary.
- [ ] Internal links are updated to point at the final destination directly.

### Affected URLs

- `https://stridelabs.example/blog/marathon-training`
