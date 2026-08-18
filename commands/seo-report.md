---
name: seo-report
description: Generate the weekly SEO report - what happened, what changed, and the top three things to do next.
---

Use the `weekly-report` skill.

To run a fresh weekly analysis:

```bash
seo-consultant audit --weekly
```

To re-render the report from the last analysis without re-collecting:

```bash
seo-consultant report --stdout
```

Summarise in chat: the health delta, the top three priorities, and anything
resolved or overdue. Link the full report file rather than pasting it.

Remember that a falling average position number is an improvement, and only
report movement that clears the noise thresholds.

Arguments: $ARGUMENTS
