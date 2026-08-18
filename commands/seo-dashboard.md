---
name: seo-dashboard
description: Generate the self-contained HTML SEO dashboard.
---

Use the `seo-dashboard` skill.

```bash
seo-consultant dashboard
```

To write it somewhere specific, for example into the user's project:

```bash
seo-consultant dashboard --out ./seo-dashboard.html
```

This re-renders from the stored analysis without calling any provider, so it is
fast. Run `seo-consultant audit` first if the data should be refreshed.

Give the user the file path and a one-line summary of what they will see. Do
not paste the HTML into chat.

Arguments: $ARGUMENTS
