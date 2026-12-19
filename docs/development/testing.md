---
id: testing
title: Testing
sidebar_label: Testing
---

# Testing

The kit is a component library that six remotes and the console build against, so its tests answer six questions,
in this order of cost. Each layer exists because the one before it cannot answer the next question.

| Question | Layer | Where | Runs |
|---|---|---|---|
| Does each component show what it should, in each state? | example tests (Vitest + Testing Library, jsdom) | `src/**/*.test.ts(x)` | `test` job, every PR |
| Does it hold for inputs nobody thought of? | property tests (fast-check, `fc.commands` for stateful hooks) | `src/**/*.prop.test.ts(x)`, see `PBT.md` | `test` (200 runs), `prop-fuzz` (2000), `fuzz-nightly.yml` (50000) |
| Would the tests notice a bug? | mutation testing (StrykerJS) | `stryker.config.json`, see `MUTATION.md` | `mutation` on PRs (incremental), `mutation-weekly.yml` |
| Is it usable and well-formed? | accessibility (axe-core) and design-token contrast | `src/a11y.test.tsx`, `src/tokens/tokens.test.ts` | `test` job |
| Does it still look the same? | visual regression (Playwright + Chromium screenshots of a static gallery, both surfaces) | `gallery/`, `visual/`, `playwright.config.ts` | `visual` job (required), not in `npm test` |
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
lowered. What is not mutated, and why, is in `MUTATION.md`: inline-style values (`Card`) are visual and are pinned by the
screenshots below, not by a unit test.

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

### Visual regression

The parts a unit test cannot judge are the **style-only** ones: `Card`'s inline styles, the `AppShell` chrome, `LaunchTile`,
the badges (`StatusPill`, `FreshnessBadge`), `KpiStat`, `Timeline`, `DataTable` and the three SVG charts. `gallery/` is a
static page built from `src/` (its own `gallery/vite.config.ts`; nothing is published) that renders each of them in its
states, once on the standard surface and once under `data-surface="monitor"`. `visual/gallery.spec.ts` screenshots one box
per case (`data-case="<surface>/<id>"`) and compares it with `visual/__screenshots__/<surface>-<id>.png`; two more shots pin
the keyboard focus ring on the shell's skip link and first nav item. Run it with `npm run test:visual` (Linux/Chromium
only, see below) or `make visual`.

Why this tool: Playwright's `toHaveScreenshot` against a gallery page is one dev dependency (`@playwright/test`, pinned
exactly) plus two bundled fonts, with no change to the jsdom suite. Vitest browser mode with `toMatchScreenshot` needs a
provider package, a React renderer and a second Vitest project, and renders the same pixels.

What makes a baseline reproducible, and what each piece costs if it is removed:

- **Same OS, browser build and fonts everywhere.** CI job `visual` runs in `mcr.microsoft.com/playwright:v<version>-noble`;
  `make visual` / `make visual-update` run that same image (`--platform linux/amd64`, the runner's architecture) with
  `npm ci` into a docker volume, so the host's macOS `node_modules` is never used. `scripts/check-visual-image.mjs` fails
  the job when the image tag in `ci.yml`, `visual-update.yml` and the Makefile differs from the exact `@playwright/test`
  version. **Never commit a baseline rendered on macOS or Windows.**
- **Deterministic fonts.** The kit's font stacks resolve to Inter and JetBrains Mono on Linux (none of `-apple-system`,
  `Segoe UI`, `SF Mono`, `Menlo` exists there). `gallery/gallery.css` ships both as woff2 (`@fontsource-variable/*`, dev
  dependencies, exact versions) so that does not depend on the image's system fonts, and the spec fails if either face is not
  loaded. The tokens are not overridden. The three symbols the kit draws as text (✓ ✕ ⚠) fall back to the image's fonts,
  which is why the image tag is pinned.
- **Nothing moves.** `animations: "disabled"`, no transitions or animations in the gallery, `reducedMotion`, fixed viewport
  1280x900 at scale 1, UTC, `en-US`, dark colour scheme, hinting and LCD text off. Every text is a literal and no case reads a
  clock. `AppShell`'s `min-height: 100vh` is neutralised in the gallery so a baseline is not viewport-high.
- **Tolerance by measurement.** `threshold: 0`, `maxDiffPixels: 0`. Measured: `make visual-update` run twice gives 22
  byte-identical PNGs (same SHA-1), `make visual` run twice gives 0 differing pixels, and CI (native amd64) compares clean
  against baselines written under emulated amd64 (the `visual-update` workflow's own PNGs were byte-identical to the
  committed ones for every case a probe change did not touch). A one-unit change of one colour channel (`#3dd68c` to `#3dd68d`) fails it.
  If a runner ever shows noise, raise `threshold` first, `maxDiffPixels` last, and write the measurement here.
- **Small.** One box per component, not per page: 22 PNGs, about 385 KB in total (plain git; the repo does not use LFS). Add a
  case as a small composition, not a full-width one, and check the total with `cat visual/__screenshots__/*.png | wc -c`.

The oracle can fail: changing `Card`'s border colour to `--wh-color-accent` fails `card` and `datatable` on both surfaces
(2808 / 1111 px differ) and the job uploads `visual-diff` (expected, actual and diff PNG per case, plus the HTML report,
14 days); so does the one-unit token change above. A missing baseline fails too, so a new gallery case cannot slip in unpinned.

**An intended visual change** (a token, a style, a new case): run `make visual-update`, look at the PNG diff in git, commit
the PNGs with the code. Without docker, run the `visual-update` workflow (`gh workflow run visual-update.yml --ref <branch>`,
then `gh run download <run-id> -n visual-baselines -D visual/__screenshots__`); it re-runs the comparison on what it wrote.
**A red `visual` job**: download the `visual-diff` artifact, open `*-diff.png`; if the change is intended, update as above.
When Playwright is bumped, change the version in `package.json`, `ci.yml`, `visual-update.yml` and the Makefile together and
regenerate every baseline in the same PR.

Not covered here: states that need a pointer (hover), layouts at other viewport widths, and anything the gallery does not
render. Behaviour and structure stay with the example tests; this layer only answers "does it look the same".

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

- **Visual regression on a real page or across browsers.** The screenshots cover the kit's components in a gallery, in
  Chromium on Linux only. Firefox/WebKit, hover states and responsive widths are not pinned.
- **End-to-end tests.** The consumers drive the kit in a real browser in their own suites.
- **Color-contrast through axe.** See above: pinned on the tokens instead.

## Commands

```bash
npm test                      # everything, properties at 200 runs
FC_RUNS=2000 npm run test:prop
npm run test:mutation         # incremental StrykerJS
npm run build && npm run check:dist
make check                    # lint typecheck test build + check-dist
make visual                   # screenshot comparison, in the CI docker image (not part of make check)
make visual-update            # regenerate visual/__screenshots__ after an intended visual change
npm run test:visual           # the same inside the Playwright image (CI job `visual`)
```
