# Scheduling the weekly run

The point of this plugin is that you set it up once and it keeps working. That
requires a recurring run.

## Setting it up

Ask Claude, or run:

```bash
seo-consultant schedule --weekday 1 --time 08:00 --timezone Asia/Karachi --json
```

- `--weekday` — 1 is Monday through 7 is Sunday
- `--time` — 24-hour `HH:MM`
- `--timezone` — any IANA identifier

This records the cadence and prints the exact job to create, in two forms —
`posixCommand` for cron/launchd, `windowsCommand` for Task Scheduler. Claude
then creates the actual recurring job as a **local job on your own machine**:
a crontab entry on macOS/Linux, a scheduled task on Windows.

This is not a cosmetic choice. Claude Code also offers cloud routines, and
they are the wrong mechanism here: a routine gets a fresh, empty sandbox on
every fire, and this product's entire value is memory between runs —
snapshots, resolved/overdue tracking, a calendar that reconciles instead of
regenerating. A stateless runner produces what looks like a normal report
every Monday while silently discarding everything that makes it a _weekly_
one. Local scheduling keeps the run on the same machine as the workspace it
reads and writes, so history just accumulates the way it does interactively.

This project deliberately does not ship its own scheduler daemon on top of
that. The OS already provides one, and a second one would be infrastructure
to maintain, debug and secure for no benefit.

### Why the printed command pins `SEO_HOME`

An interactive run — `/seo-connect`, `/seo-audit` — resolves its workspace
through `CLAUDE_PLUGIN_DATA`, a variable only Claude Code's plugin runtime
sets. A cron entry or Task Scheduler action never has it. Without an explicit
`SEO_HOME=<path>` pinned into the job, a scheduled run resolves a _different_,
empty workspace and fails with "no site configured" — every week, silently,
in a way that never points back at scheduling as the cause. The `posixCommand`
and `windowsCommand` values already have this pinned to the workspace your
current session is using; use them as printed rather than retyping the
command by hand.

## Why Monday at 8am

Monday morning is when the previous week is complete and the current week's work
is still unplanned — the moment when a report can actually change what happens.

The default timezone is `Asia/Karachi` for this project's original deployment,
but it is only a default. Set your own; the system uses it for both scheduling
and week boundaries.

## What a scheduled run does

1. Pulls the last complete Monday–Sunday week from Search Console and GA4
2. Crawls the site
3. Compares everything against the stored snapshot
4. Identifies wins, losses, new opportunities, resolved issues and overdue items
5. Runs all eight analyses and recalculates priorities
6. Reconciles the content calendar — adding, retiring and measuring
7. Regenerates the report and dashboard
8. Writes the new snapshot

It does not re-run the deep historical audit. That is expensive and rarely
changes week to week; use `seo-consultant audit` when you want it.

## Requirements

A scheduled run needs a **Composio project API key** (`ak_` prefix), because
there is no conversation from which to make MCP tool calls — this is separate
from the personal key used to add the Composio MCP connector interactively.
Add it in plugin settings (stored in your OS keychain) or export
`COMPOSIO_API_KEY` in the scheduled job's own environment, alongside the
pinned `SEO_HOME`.

Without a key, everything still works interactively; only unattended runs are
unavailable, and `seo-consultant schedule` says so explicitly rather than
letting the job fail silently at 8am.

## Week boundaries and latency

Two details that a naive implementation gets wrong:

**Search Console lags about three days.** Every window is offset accordingly, so
a scheduled run never reports partially-populated data as a collapse.

**Weeks are compared whole.** Monday–Sunday against the previous Monday–Sunday,
never a partial week against a full one — otherwise every Monday would show a
fictional decline.

A run at 08:00 Asia/Karachi is 03:00 UTC, still the previous day in UTC. The
date logic resolves "today" in the configured timezone, so the window does not
silently shift by a day.

## Changing or stopping it

```bash
seo-consultant schedule --weekday 3 --time 09:30 --timezone America/New_York
seo-consultant schedule --clear
```

`--clear` only forgets the recorded cadence. Remove the actual crontab entry
or scheduled task yourself (`crontab -e`, or Task Scheduler's UI / `schtasks
/delete`) — the CLI has no way to reach back into either.

## What you get each week

A short summary in chat — the health delta, the top three priorities, anything
resolved or overdue — plus a regenerated dashboard and a full report on disk.

The summary is deliberately brief. The point of a weekly consultant is that most
weeks the answer is "here are three things", not a forty-page document.
