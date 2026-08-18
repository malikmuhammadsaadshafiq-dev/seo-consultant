# Lessons

Things that went wrong, and what they taught. Written down because the cost of
rediscovering them is high and the trigger conditions are easy to forget.

Each entry: **what happened**, _how it was caught_, _what to do differently_.

---

## L1. "Available in the UI" ≠ "reachable from this session"

**What happened:** Spent four turns insisting the Composio MCP connector was not
installed. It was. The user was right.

**Why the checks failed:** claude.ai connectors register under an **opaque UUID
namespace** — `mcp__3e5adb87-82a8-4125-88e3-a52f83003aa7__COMPOSIO_*` — with no
"composio" anywhere in the tool name. So:

- `ToolSearch` for `+composio` → nothing (name filter, wrong assumption)
- `claude mcp list` → nothing (lists Claude Code MCP servers, a _different_
  registry from claude.ai connectors)
- grepping `~/.claude.json`, `.mcp.json` → nothing (same reason)

Three checks, all confidently wrong, all measuring the wrong surface.

**Do differently:**

- Never conclude "not installed" from a tool-_name_ search. Namespaces can be
  opaque. Search by _capability_ and by the vendor's tool naming
  (`GOOGLESEARCHCONSOLE_*`), not by vendor name.
- When a user says they can see it and you cannot, assume **two different
  surfaces** before assuming they are mistaken. Ask what screen they are on.
- Repeating a negative finding with more confidence is not new evidence.

---

## L2. Read `curl | sh` before running it

**What happened:** Asked to run `curl -fsSL https://composio.dev/install | sh`.
Downloaded and inspected first. Line 200 of the installer:

```sh
'MINGW64'* | 'MSYS'* | 'CYGWIN'*)
    error 'Windows is not supported. Use WSL...'
```

**Payoff:** Diagnosed in seconds instead of via an opaque failure, and knew the
exact reason and the exact remedy.

**Do differently:** Always fetch-then-read for pipe-to-shell installers. It costs
one extra command and it is the difference between "it failed" and "it refuses
Windows at line 200, here is the WSL path."

---

## L3. Distinguish "no result" from "not measured"

**What happened:** `seo-consultant technical` printed **"✓ No technical issues
detected"** after an MCP-mode run that never crawled the site. A clean bill of
health from a check that never ran.

**Root cause:** Capabilities were detected _before_ collection, so they described
intent. The crawl never happened, but the capability report still claimed
crawler coverage.

**Fix:** `reconcileCapabilities()` downgrades any capability whose data did not
actually arrive, applied in the orchestrator. Commands now say "Technical audit
unavailable — the last run had no crawl data."

**Do differently:** Any time output can be empty, ask whether empty means _we
looked and found nothing_ or _we never looked_. Those must never render the
same. This is the single most dangerous class of bug in this product.

---

## L4. Write the tests; they find real bugs

**What happened:** Writing the suite surfaced six genuine defects, not test
scaffolding problems:

1. Spoke grouping merged unrelated queries — positional "modifier" keys split
   _running shoes for flat feet_ from _best running shoes flat feet_ while
   merging _best running shoes_ with _trail running shoes_. Replaced with
   agglomerative token similarity at 0.55.
2. Gap detection accepted any ranking page as "served". A general page ranking
   18th does not _own_ a sub-topic. Now requires a dedicated page.
3. `auditTechnical` with no crawl reported the entire site as orphaned — every
   page has zero recorded inbound links when nothing was crawled.
4. Anchor variation exhausted its candidate pool and emitted the same anchor
   three times — the exact footprint the engine exists to avoid.
5. Homepage flagged as orphaned. Nothing links "up" to `/`; it is never orphaned.
6. Title drafter appended "2026" to a query already containing "2025".

**Do differently:** Two more found only by _running_ the thing (L3, L6). Tests
and live execution catch different bug classes. Do both.

---

## L5. Cannibalization winner: query-level performance, not page totals

**What happened:** The consolidation recommendation picked the wrong URL. Scoring
used the page's _total_ revenue, so a high-revenue page won a conflict for a
query it barely ranked for.

**Fix:** Query-level clicks dominate; commercial value enters only as a bounded
tie-breaker (`min(revenuePerSession, 50) * 2`).

**Do differently:** When ranking within a query, weight by that query's own
performance. Page-level aggregates leak in from unrelated traffic.

---

## L6. Wall-clock reads break reproducibility

**What happened:** `computeHealthScore` stamped `computedAt` from
`new Date()`. Two runs over identical data produced different bytes, so the CI
check that regenerates committed examples failed on every run.

**Fix:** Timestamp passed in from the run. Test asserts
`JSON.stringify(a) === JSON.stringify(b)` for identical inputs.

**Do differently:** In a pipeline that must be reproducible, `Date.now()` in a
pure function is a bug. Thread the run timestamp through.

---

## L7. Bash heredocs are unreliable here for large content

**What happened:** Multiple `cat > file << 'EOF'` calls with large TypeScript /
Markdown bodies failed with `unexpected EOF while looking for matching`, leaving
files unwritten. Cost two wasted round-trips.

**Do differently:** Use the `Write` tool for source files. For batches of many
files, write a Node script and execute it — that worked reliably every time.

---

## L8. Generated output must not be hand-formatted

**What happened:** Prettier reformatted the committed markdown in `examples/`,
but the generator emits unformatted text — so the CI reproducibility check
failed permanently.

**Fix:** `examples/` added wholesale to `.prettierignore`.

**Do differently:** Anything a generator owns is off-limits to formatters and
linters. Pick one owner per file.

---

## L9. Two things are both called "connecting Composio"

**What happened:** Several turns lost to an ambiguity worth naming explicitly.

|                        | What it means                            | Where                                  | Symptom when missing           |
| ---------------------- | ---------------------------------------- | -------------------------------------- | ------------------------------ |
| Composio ↔ Google      | OAuth broker holds the Google connection | Composio dashboard / auth link         | `has_active_connection: false` |
| Claude Code ↔ Composio | MCP server exposes the tools             | connector settings or `claude mcp add` | no tools in the tool list      |

Both are required. They fail differently and are diagnosed differently. The user
correctly guessed the first one was missing while everyone was debugging the
second.

**Do differently:** Ask _which_ of the two is in question before diagnosing.

---

## L10. Verify a credential in isolation before wiring anything

**What happened:** Debugged MCP registration at length while the API key was
invalid. Composio returned `APIKey_InvalidAPIKey` (401). Since the MCP server
authenticates with the _same_ key, no amount of registration work could have
succeeded.

**Do differently:** One command, first:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H "x-api-key: $K" \
  "https://backend.composio.dev/api/v3/toolkits?limit=1"
```

`200` → proceed. `401` → stop, nothing downstream can work. Test the credential
before the plumbing.

---

## L11. Never accept a pasted credential without flagging it

**What happened:** A live API key was pasted into chat twice.

**Handled by:** Flagging exposure immediately, verifying nothing reached disk or
git (`git check-ignore`, secret scan), advising rotation, and directing the key
to the keychain rather than a file.

**Do differently:** Raise it once, clearly, and give the path that keeps the key
out of the transcript (`read -rs`). If the user rotates and reaffirms, that is
their decision — proceed, and do not re-litigate.
