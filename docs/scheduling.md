# Scheduling the weekly run

The point of this plugin is that you set it up once and it keeps working. That
requires a recurring run.

## Setting it up

Ask Claude, or run:

```bash
seo-consultant schedule --weekday 1 --time 08:00 --timezone Asia/Karachi
```

- `--weekday` — 1 is Monday through 7 is Sunday
- `--time` — 24-hour `HH:MM`
- `--timezone` — any IANA identifier

This records the cadence and prints the command and cron expression. Claude then
creates the actual recurring routine using Claude Code's own scheduling, running:

```bash
seo-consultant audit --weekly
```

This project deliberately does not ship a scheduler daemon. The host already
provides one, and a second one would be infrastructure to maintain, debug and
secure for no benefit.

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

A scheduled run needs a **Composio API key**, because there is no conversation
from which to make MCP tool calls. Add one in plugin settings — it is stored in
your OS keychain.

Without a key, everything still works interactively; only unattended runs are
unavailable, and `seo-consultant schedule` says so explicitly rather than
failing silently at 8am.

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

Also remove the routine itself through Claude Code's scheduling interface.

## What you get each week

A short summary in chat — the health delta, the top three priorities, anything
resolved or overdue — plus a regenerated dashboard and a full report on disk.

The summary is deliberately brief. The point of a weekly consultant is that most
weeks the answer is "here are three things", not a forty-page document.
