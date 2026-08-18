# SEO Consultant

An autonomous SEO consultant that runs inside Claude Code. Turns a user's real
Search Console + GA4 data into prioritized, shippable SEO work every week.
TypeScript, ESM, **zero runtime dependencies**.

## Commands

```bash
npm run validate        # typecheck + lint + format + tests + plugin validation — RUN BEFORE EVERY COMMIT
npm test                # vitest, ~230 tests
npm run build           # tsc -> dist/
npm run examples        # regenerate examples/ from the fixture (CI fails on drift)
npm run validate:plugin # manifest, skill/command frontmatter, secret scan

node dist/cli/index.js setup      # onboarding checklist
node dist/cli/index.js doctor     # diagnose; --refresh-tools re-discovers Composio slugs
node dist/cli/index.js audit      # full run; --weekly for the Monday comparison
```

Local dev needs no Composio account — `src/examples/fixture.ts` covers every
analysis path and provider adapters take an injected `fetch`.

## Layout

| Path                               | Role                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `src/core/`                        | Types + `Provenance`, errors, dates (GSC lag), **URL canonicalization** |
| `src/integrations/`                | Composio client, GSC, GA4, crawler, backlinks, capabilities             |
| `src/data/`                        | The GSC↔GA4 join — the highest-value operation in the system            |
| `src/state/`                       | Snapshots, ledger, change detection (this is the "memory")              |
| `src/scoring/`                     | `assessPriority` + health score — the only ranking authority            |
| `src/intelligence/`                | The 8 analyses + orchestrator                                           |
| `src/reporting/`, `src/dashboard/` | Markdown report, self-contained HTML                                    |
| `skills/`, `commands/`             | Claude Code plugin surface (9 skills, 12 commands)                      |

## The rules

@.claude/memory/conventions.md

## Gotchas that bite

- **Lower average position is better.** 12.4 → 8.1 is an improvement. Getting
  the arrow backwards is the classic SEO reporting bug.
- **Site totals come from the `page` dimension, not `query`.** Google withholds
  long-tail queries; summing them understates traffic by 30%+. The keyword table
  legitimately will not sum to the site total.
- **GSC `ctr` is a 0–1 ratio.** Never average it — recompute `clicks / impressions`.
- **Composio slugs are `GOOGLE_SEARCH_CONSOLE_*`**, not `GOOGLESEARCHCONSOLE_*`.
  Verified against a live account; the first guess was wrong in all four cases.
- **GA4 renamed `conversions` → `keyEvents`** and rejects the other name.
  `averageEngagementTime` and `exits` do not exist.
- **Bash heredocs fail here on large files.** Use the Write tool, or a Node
  script for batches.
- `examples/` is generator-owned: never hand-edit, never format.

## Deeper context — read when relevant, not by default

These are deliberately _not_ imported. Importing all of them would add ~540
lines to every prompt, and each is situational:

- `.claude/memory/decisions.md` — before changing anything structural. 13 decisions
  with rationale and rejected alternatives.
- `.claude/memory/integrations.md` — before touching Composio/GSC/GA4. Separates
  what was **measured** against a live account from what is still **assumed**;
  do not silently promote the latter.
- `.claude/memory/lessons.md` — when debugging, or when a check "proves" something
  is missing. L1 is four turns lost to exactly that.

## Working here

- YOU MUST run `npm run validate` before committing. It is what CI runs.
- Conventional commits; the message states the _effect_, not the file list.
- Do not commit or push unless asked. Branch first if on `main`.
- Never commit a credential. `.env` is gitignored and local-dev only; production
  secrets live in the OS keychain via `plugin.json` `sensitive: true`.
