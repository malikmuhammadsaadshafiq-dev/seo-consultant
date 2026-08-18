---
name: seo-schedule
description: Schedule the weekly SEO run - defaults to Monday 8:00 AM in your timezone.
---

Set up the recurring weekly SEO run as a local job on the user's own machine —
cron on macOS/Linux, Task Scheduler on Windows. Do not use Claude Code's cloud
routines for this: a routine gets a fresh, empty sandbox on every fire, and
this product's entire value is memory between runs (snapshots, resolved/
overdue tracking, a calendar that reconciles instead of regenerating). A
stateless runner produces what looks like a normal report every Monday while
silently discarding everything that makes it a _weekly_ one.

1. Ask the user for their timezone rather than assuming — a user in another
   region wants their own morning, not Asia/Karachi. Weekday is 1 (Monday)
   through 7 (Sunday).

2. Record the cadence and get the exact job to create:

   ```bash
   seo-consultant schedule --weekday 1 --time 08:00 --timezone Asia/Karachi --json
   ```

   The output includes `posixCommand` and `windowsCommand` — each one pins
   `SEO_HOME` to the exact workspace this session resolved. That pin matters:
   a cron entry or Task Scheduler action never has `CLAUDE_PLUGIN_DATA`, which
   is how an interactive run finds its workspace. Without the pin, the
   scheduled job resolves a different, empty workspace and fails with "no
   site configured" — every week, silently, with no error that points back at
   scheduling.

3. Check `seo-consultant doctor` or the workspace status for whether a
   Composio API key is configured (`apiMode`). If not, stop and tell the user
   plainly: an unattended job has no conversation to drive MCP tool calls, so
   it needs its own credential — a Composio **project** API key (`ak_`
   prefix, different from the personal key used to connect the MCP server),
   set in Claude Code plugin settings or exported as `COMPOSIO_API_KEY` in the
   job's own environment alongside `SEO_HOME`. Do not create the job until
   this is resolved; a job that will fail every run is worse than no job.

4. Create the actual recurring job using the exact command from step 2:

   **macOS/Linux** — add a crontab entry:

   ```bash
   (crontab -l 2>/dev/null; echo "0 8 * * 1 <posixCommand>") | crontab -
   ```

   Use the real `cron` value and `posixCommand` from step 2's output, not this
   placeholder. Verify with `crontab -l`.

   **Windows** — create a scheduled task:

   ```powershell
   schtasks /create /tn "SEO Consultant Weekly" /tr "<windowsCommand>" /sc weekly /d MON /st 08:00
   ```

   Use the real `windowsCommand` value from step 2's output. Verify with
   `schtasks /query /tn "SEO Consultant Weekly"`.

   Ask which OS the user is on if it isn't already obvious from context.

Confirm concisely, naming the actual mechanism:

> Done. A weekly cron job (or scheduled task) will run every Monday at 8:00 AM
> PKT and read/write your existing workspace.

Arguments: $ARGUMENTS
