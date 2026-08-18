---
name: seo-setup
description: Start here. Walks a new user through connecting Composio, authorizing Google, and getting to a first audit.
---

The onboarding walkthrough. Run this when the user is new, when nothing is
configured, or whenever they ask how to get started.

1. Show them where they are:

   ```bash
   seo-consultant setup
   ```

   Steps marked `?` cannot be verified from the CLI, because Claude Code's MCP
   servers and Composio's connections are not visible to it. Do not present a
   `?` as either done or failed.

2. Work through whatever is incomplete, one step at a time. Do not dump all six
   at once — ask for the one thing you need, wait, then continue.

   **If the Composio MCP tools are not available to you**, that is step 1–3 and
   it is the step almost everyone is missing. Give the user this, filled in with
   their own key:

   ```bash
   claude mcp add --transport http composio https://connect.composio.dev/mcp --headers "X-API-Key:<their-key>"
   ```

   They get the key by signing up at https://composio.dev. Tell them the free
   tier is enough to start. After they add it they must restart Claude Code, and
   Composio will hand them a Google authorization link the first time a Google
   tool runs — they need to approve **both** Search Console and Analytics, since
   approving only one leaves half the analysis unavailable.

   Never guess a property name to work around a missing connection. An invented
   property produces a confident report about a site that does not exist.

3. Once the Composio tools are available, hand off to `/seo-connect` to discover
   and select properties, then run the initial audit. Do not stop at a
   configuration confirmation — the user came for SEO help.

4. Offer `/seo-schedule` only after they have seen real output, when the value
   of a recurring run is obvious rather than hypothetical.

Keep it short. A new user reading six steps of preamble before seeing a single
number will not finish.

Arguments: $ARGUMENTS
