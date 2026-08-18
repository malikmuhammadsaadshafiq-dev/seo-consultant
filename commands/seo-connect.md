---
name: seo-connect
description: Connect Google Search Console and GA4 through Composio, and select which properties to analyze.
---

Set up the user's SEO workspace using the `seo-consultant` skill.

1. Check current state:

   ```bash
   seo-consultant status
   ```

2. Discover available properties:

   ```bash
   seo-consultant connect --list --json
   ```

   If that fails because no Composio API key is configured, use the Composio
   MCP tools directly to list Search Console sites and GA4 properties.

   If Composio is not connected at all, do not stop at saying so — that names
   the task without saying how to do it. Give them the command:

   ```bash
   claude mcp add --transport http composio https://connect.composio.dev/mcp --headers "X-API-Key:<their-key>"
   ```

   The key comes from https://composio.dev. They restart Claude Code, then
   Composio hands them a Google authorization link on first use, which must
   cover both Search Console and Analytics. `/seo-setup` walks the whole
   sequence if they want it step by step.

   Never guess property names to route around a missing connection.

3. Show the real properties returned and let the user choose. If there is
   exactly one of each, select them and say so rather than asking.

4. Configure:

   ```bash
   seo-consultant connect --gsc "<property>" --ga4 "<propertyId>" --site-url "<url>"
   ```

5. Report which capabilities are now live and which are not, with the fix for
   each gap.

6. Offer to run the initial audit immediately. Most users want results, not a
   configuration confirmation.

Arguments: $ARGUMENTS
