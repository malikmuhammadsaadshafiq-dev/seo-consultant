---
name: seo-schedule
description: Schedule the weekly SEO run - defaults to Monday 8:00 AM in your timezone.
---

Set up the recurring weekly SEO run.

1. Record the cadence:

   ```bash
   seo-consultant schedule --weekday 1 --time 08:00 --timezone Asia/Karachi
   ```

   Ask the user for their timezone rather than assuming — a user in another
   region wants their own morning, not Asia/Karachi. Weekday is 1 (Monday)
   through 7 (Sunday).

2. Create the actual recurring routine using Claude Code's own scheduling
   capability, running:

   ```bash
   seo-consultant audit --weekly
   ```

   Do not build a custom scheduler — the host already provides one.

3. If no Composio API key is configured, tell the user plainly that unattended
   runs need one, because a scheduled run has no conversation from which to
   make MCP tool calls. Interactive runs are unaffected.

Confirm concisely:

> Done. Your SEO consultant will run every Monday at 8:00 AM PKT.

Arguments: $ARGUMENTS
