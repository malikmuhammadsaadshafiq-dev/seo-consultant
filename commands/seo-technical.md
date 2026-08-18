---
name: seo-technical
description: Show technical SEO issues and generate developer tickets with acceptance criteria.
---

Use the `technical-seo` skill.

```bash
seo-consultant technical --limit 20
```

Lead with impact rather than issue names, and order by traffic at risk. Show
critical and high severity issues; summarise the count of medium and low rather
than listing them.

Full developer tickets are written to `developer-tickets.md` in the artifacts
directory, formatted to paste into Jira, Linear or GitHub. Offer that file when
the user is ready to hand work to an engineer.

If no crawl data exists, say so — a technical audit cannot be produced from
Search Console data alone.

Arguments: $ARGUMENTS
