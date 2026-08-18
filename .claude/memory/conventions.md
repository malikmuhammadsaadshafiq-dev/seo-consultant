# Conventions

The invariants of this codebase. Violating one of these is a defect even when
the tests pass, because most of them exist to protect a property that is
invisible until it breaks in front of a client.

If you are changing code here, this is the shortest useful thing to read.

---

## The four rules that are not negotiable

### 1. Never state a number you did not measure

Every SEO figure comes from a provider response or from arithmetic over one.
Every record carries `Provenance` with a `confidence`:

| Level      | Meaning                                       | How it must surface  |
| ---------- | --------------------------------------------- | -------------------- |
| `observed` | Straight from a provider API                  | Quoted plainly       |
| `derived`  | Deterministic arithmetic over observed values | Quoted plainly       |
| `modeled`  | Documented formula + stated assumptions       | Labelled **modeled** |
| `inferred` | A judgement call (intent, clustering)         | Labelled as inferred |

The label must survive into the report _and_ the dashboard. If data is
unavailable, say so and name the fix. There is no acceptable fallback that
estimates — a fabricated backlink profile is worse than none, because it looks
actionable.

### 2. Every finding ships a fix

An `Opportunity` without an `Action` is a complaint, not a feature. Content
problems produce briefs or on-page edits; technical problems produce tickets
with acceptance criteria.

### 3. Errors explain themselves

`SeoError` **cannot be constructed without `remediation`**. That is deliberate
and load-bearing. Four questions, every time: what failed, why, what still
works, what to do next.

### 4. One prioritization engine

All ranking goes through `assessPriority`. If a skill scores its own findings,
"high priority" stops meaning the same thing across skills and the top-3 list
becomes incomparable. Add a factor to the engine instead.

---

## Empty vs unmeasured

**The most dangerous bug class in this product.** "We looked and found nothing"
and "we never looked" must never render the same way.

Before shipping any code path that can produce an empty result, ask: _if the
data source were absent, what would this print?_ If the answer is a clean bill
of health, it is a bug. Use `has(capabilities, …)` and say
"unavailable — no crawl data" instead.

`reconcileCapabilities()` downgrades any capability whose data did not arrive.
Capabilities detected before collection describe _intent_, not reality.

---

## Determinism

Identical inputs must produce byte-identical output.

- No `Date.now()` / `new Date()` inside analysis functions — thread the run's
  `now` through.
- IDs come from `stableId()`, built only from _identity_ inputs (URL, query),
  never from metrics or timestamps. Week-over-week state tracking depends on it.
- Tests assert `JSON.stringify(a) === JSON.stringify(b)`.
- CI regenerates `examples/` and fails on any diff.

---

## Direction of change

- **Lower average position is better.** 12.4 → 8.1 is an improvement. Report
  arrows must reflect that. This is the classic SEO reporting bug.
- Movement below the noise thresholds is not a story. See `CHANGE_THRESHOLDS`:
  100+ impressions, 1.5+ position change, 10 clicks **and** 15%.

---

## Human-owned state is sacred

Once someone sets a calendar entry to `IN_PROGRESS`, `PUBLISHED` or
`COMPLETED`, no automated pass changes it. Automation may append history and
measure results. The status belongs to the person.

---

## Untrusted input

Search queries come from the open internet and are rendered verbatim.

- HTML: escape everything (`esc()` in the dashboard). A query containing
  `<script>` must not reach the DOM.
- CSV: fields starting `= + - @` are prefixed with `'`. Otherwise Excel and
  Sheets execute them as formulas.
- Markdown tables: escape pipes or the table structure breaks.

All three have tests. Do not remove them.

---

## Secrets

- Declared `sensitive: true` in `plugin.json` → OS keychain, never `settings.json`.
- `redact()` filters every log line, error and artifact.
- `.env` is local-dev only and gitignored.
- No code path writes a credential into a report, dashboard, snapshot or the
  calendar.
- `npm run validate:plugin` scans for committed credentials; CI runs it too.

---

## Adding an integration

1. Write the normalizer as a **pure exported function first.** It must accept the
   raw provider envelope, a Composio-wrapped envelope, and a bare array — the
   wrapping differs between REST, MCP and provider versions.
2. Add the operation to `OPERATIONS` with candidate slugs _and_ discovery
   keywords. Never a single hardcoded slug. See `decisions.md` D5.
3. Register the capability in `capabilities.ts` so it degrades cleanly.
4. Test the normalizer against realistic malformed input.

---

## Skills vs code

Methodology lives in `skills/*/SKILL.md`. Computation lives in `src/`.

Arithmetic done in a prompt drifts between runs, cannot be tested and cannot be
audited. Copy written by a template reads like a template. So the CLI drafts
grounded copy from observed query data, and the skill instructs Claude to
sharpen the language — never to change the keyword targeting, which came from
data.

A skill that does arithmetic in prose will drift from the code. Move it.

---

## Style

- Comments explain **why**, not what. If it restates the code, delete it.
- Non-obvious constants carry their justification (`SPOKE_SIMILARITY_THRESHOLD`
  documents why 0.55 and not 0.5).
- Conventional commits. The message says the _effect_, not the file list.
- `npm run validate` before every commit — typecheck, lint, format, tests,
  plugin validation. Same as CI.
- `examples/` is generator-owned: never formatted, never hand-edited.
