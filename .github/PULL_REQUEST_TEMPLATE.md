## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## Why

<!-- The problem it solves. -->

## How to verify

<!-- The commands a reviewer should run, and what they should see. -->

```bash
npm run validate
```

## Checklist

- [ ] `npm run validate` passes (typecheck, lint, format, tests, plugin validation)
- [ ] New behaviour has tests, and they fail without the change
- [ ] No SEO figure is produced without provenance, and modeled values are labelled as modeled
- [ ] No credentials, real customer data, or private URLs are included
- [ ] Errors added or changed explain what failed, why, what still works, and what to do next
- [ ] `npm run examples` regenerated if the analysis output changed
- [ ] Docs updated if behaviour or configuration changed
