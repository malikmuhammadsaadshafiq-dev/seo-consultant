# Contributing

Thanks for considering a contribution.

## Getting set up

```bash
git clone https://github.com/malikmuhammadsaadshafiq-dev/seo-consultant.git
cd seo-consultant
npm install
npm run build
npm run validate
```

`npm run validate` runs typecheck, lint, format check, the full test suite, and
plugin validation. It is exactly what CI runs, so if it passes locally it will
pass there.

You do not need a Composio account or any API key to develop. The synthetic
fixture in `src/examples/fixture.ts` covers every analysis path, and provider
adapters are tested with an injected `fetch`.

## The rules that matter

Most of this project is ordinary TypeScript. Four constraints are not
negotiable, because they are what makes the output trustworthy.

### 1. Never invent a number

Every SEO figure must come from a provider response or from arithmetic over
one. If you add a metric, it carries `Provenance`. If it is the output of a
formula rather than a measurement, it is `modeled`, the formula is documented,
and the label survives all the way to the report and the dashboard.

If data is unavailable, say so. There is no acceptable fallback that estimates.

### 2. Every finding ships a fix

An `Opportunity` without an `Action` is not a feature, it is a complaint.
Content problems produce briefs or on-page edits; technical problems produce
tickets with acceptance criteria.

### 3. Errors explain themselves

`SeoError` cannot be constructed without `remediation`. That is deliberate.
When you add an error, answer four questions: what failed, why, what still
works, and what should the user do next.

### 4. One prioritization engine

All ranking goes through `assessPriority`. If a skill scores its own findings,
"high priority" stops meaning the same thing across skills and the top-3 list
becomes incomparable. Add a factor to the engine instead.

## Testing

Write the test first where you can. Tests should describe behaviour a user
would care about, and the comment should explain _why_ the case matters, not
restate the assertion.

```bash
npm test                 # full suite
npm run test:watch       # while developing
npm run test:coverage    # with thresholds
```

If you change analysis output, regenerate the committed examples so the docs
stay honest:

```bash
npm run build && npm run examples
```

CI fails if they drift.

## Adding an integration

1. Write the normalizer as a **pure exported function** first. It must handle
   the raw provider envelope, a Composio-wrapped envelope, and a bare array —
   the wrapping varies between REST, MCP and provider versions.
2. Add the logical operation to `OPERATIONS` in `src/integrations/tool-registry.ts`
   with candidate slugs and discovery keywords. Never hardcode a single slug:
   a rename upstream would otherwise fail at 8am on a Monday with an opaque 404.
3. Register the capability in `src/integrations/capabilities.ts` so it degrades
   cleanly when unavailable.
4. Test the normalizer against realistic malformed input.

## Adding a skill

Skills live in `skills/<name>/SKILL.md`. The `description` is how Claude
decides whether to load it, so make it concrete and mention the words a user
would actually type. Keep methodology in the skill and computation in
`src/` — a skill that does arithmetic in prose will drift from the code.

## Commit messages

Conventional commits: `feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`.
Describe the effect, not the file list.

Good: `fix: exclude the homepage from orphan-page detection`
Not useful: `update`, `changes`, `final2`

## Code of conduct

Be decent. Assume good faith. Critique the work rather than the person.
