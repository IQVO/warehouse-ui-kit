---
id: testing
title: Testing
sidebar_label: Testing
---

# Testing

The kit is a component library that six remotes and the console build against, so its tests answer five questions,
in this order of cost. Each layer exists because the one before it cannot answer the next question.

| Question | Layer | Where | Runs |
|---|---|---|---|
| Does each component show what it should, in each state? | example tests (Vitest + Testing Library, jsdom) | `src/**/*.test.ts(x)` | `test` job, every PR |
| Does it hold for inputs nobody thought of? | property tests (fast-check, `fc.commands` for stateful hooks) | `src/**/*.prop.test.ts(x)`, see `PBT.md` | `test` (200 runs), `prop-fuzz` (2000), `fuzz-nightly.yml` (50000) |
| Would the tests notice a bug? | mutation testing (StrykerJS) | `stryker.config.json`, see `MUTATION.md` | `mutation` on PRs (incremental), `mutation-weekly.yml` |
| Is it usable and well-formed? | accessibility (axe-core) and design-token contrast | `src/a11y.test.tsx`, `src/tokens/tokens.test.ts` | `test` job |
| Does a consumer still build against it? | API surface + built package + consumer builds | `src/index.api.test.ts`, `scripts/check-dist.mjs`, CI job `consumers` | `test`, `build`, `consumers` |

## Layers

### Example tests

Vitest + React Testing Library on jsdom. Query by role and accessible name, not by class or structure; assert what a
person (or a screen reader) gets. Every component has the three states a consumer hits: data, empty or missing, and
the degenerate input (zero, one, a very long label, `NaN`). `src/test/setup.ts` registers the jest-dom matchers and
cleans up after each test. `vitest.config.ts` is separate from `vite.config.ts` so tests never reach the published types.

### Property tests

`fc` properties over the formatters, the chart geometry, the badges, `Timeline`, `KpiStat`, `DataTable` and `useFetch`
(a model of refetch, out-of-order answers and polling). `src/test/fc.ts` reads `FC_RUNS` and `FC_SEED`. Render-heavy
properties go through `src/test/renderOnce.ts`: jsdom keeps a `<style>` element's tree alive until the next event-loop
turn, so a synchronous property that renders thousands of components must yield once per case or it exhausts the heap.

### Mutation testing

A mutant is a small change to `src/` (a flipped condition, an emptied string). A mutant no test fails on survived,
which means a test is too weak. The threshold in `stryker.config.json` is the measured score, floored, and is never
lowered. What is not mutated, and why, is in `MUTATION.md`: inline-style values (`Card`) are visual and belong to a
visual-regression tool, not to a unit test.

### Accessibility

`src/a11y.test.tsx` renders every component in every state a consumer can put it in and runs axe-core (WCAG 2.x A and
AA plus best practice). It proves its own oracle: three known-bad fragments must be reported. Two axe rules are off
because jsdom cannot answer them: `color-contrast` (no computed colour; covered below) and `region` (a component is a
fragment, not a page).

Contrast is pinned where it is decidable: on the **design tokens**. `src/tokens/tokens.test.ts` computes the WCAG ratio of
every text colour on every surface, every status colour on its own background and on the page, and the focus ring.
Re-darkening `--wh-color-text-faint` (the 3.36:1 value that failed AA once) fails it. The same file checks that every
`var(--wh-*)` in the kit names a declared token, that no token is declared twice, and that the monitor surface changes
sizing only.

### Public API and the built package

`scripts/api-surface.json` is the export contract. `src/index.api.test.ts` compares it with the runtime exports and
pins the public types with `expectTypeOf` (checked by `npm run typecheck`). `scripts/check-dist.mjs`, run by the `build`
job and by `make check`, checks the **built** package: entry points exist, the bundle exports exactly that list, the type
declarations name each export, the stylesheet carries the tokens, and `react` / `react-dom` stay peers instead of being
bundled. Removing or renaming an export is a breaking change for every consumer: edit `api-surface.json` in the same commit.

### Consumer contract

The console and `warehouse-floor-client` depend on the kit through `file:../warehouse-ui-kit`, and their own CI checks out
this repo's `develop`, so a breaking change used to turn their CI red only after it merged. The `consumers` job builds the
kit from the PR and type-checks, tests and builds each consumer against it. A red job means: make the change compatible, or
open the matching consumer PR first and link it.

## What is deliberately not here

- **Visual regression** (screenshots). The remaining untested surface is inline style values; a screenshot tool is the
  right instrument and is not adopted yet. Until then `Card`'s styling is covered only by the a11y and token tests.
- **End-to-end tests.** The consumers drive the kit in a real browser in their own suites.
- **Color-contrast through axe.** See above: pinned on the tokens instead.

## Commands

```bash
npm test                      # everything, properties at 200 runs
FC_RUNS=2000 npm run test:prop
npm run test:mutation         # incremental StrykerJS
npm run build && npm run check:dist
make check                    # lint typecheck test build + check-dist
```
