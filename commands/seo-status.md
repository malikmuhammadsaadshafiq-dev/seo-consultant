---
name: seo-status
description: Show SEO setup status - what is connected, what is not, run history, and the content calendar summary.
---

```bash
seo-consultant status
```

Report which capabilities are available and which are not, with the specific
fix for each gap. Include the run history and calendar summary.

If something is misconfigured, run diagnostics:

```bash
seo-consultant doctor
```

If a provider call has started failing with a 404, the Composio tool catalog
may have changed. Re-discover it:

```bash
seo-consultant doctor --refresh-tools
```

Arguments: $ARGUMENTS
