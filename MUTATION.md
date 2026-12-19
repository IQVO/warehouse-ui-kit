# Mutation testing

> Fleet standard, section 4 (wave 2). Tool: StrykerJS with `@stryker-mutator/vitest-runner`, config in
> `stryker.config.json`. It measures whether the tests in `PBT.md` and the example tests would notice a bug: each
> mutant is a small change to `src/` (a flipped condition, an emptied string, `>` for `>=`), and a mutant that no
> test fails on "survived".

## How to run

```bash
npm run test:mutation          # (or make mutation) incremental run against reports/stryker-incremental.json (what the PR job does)
npx stryker run --force        # every mutant again (what the weekly job does)
npx stryker run --mutate src/hooks/useFetch.ts --incrementalFile reports/probe.json   # one file, own baseline
```

The HTML report lands in `reports/mutation/mutation.html` (the JSON next to it); `reports/` and `.stryker-tmp/` are
gitignored. A full run takes about 8-11 minutes on a laptop with 4 workers (1003 mutants, 75 of them static and
ignored); an incremental run after a test-only change took 3 minutes. Delete `reports/` after changing `mutate`:
the incremental file keeps files that are no longer mutated and the printed score is then wrong.

## What is mutated, and what is not

Mutated: every `src/**/*.ts` that is not a test, test support (`src/test/**`), a `.d.ts` or the `src/index.ts`
re-export barrel (`useFetch.ts`, `format.ts`, `chartCommon.ts`), plus the components that take decisions:
`BarChart`, `LineChart`, `FunnelChart` (geometry), `KpiStat` (tone/state/format), `StatusPill` and
`FreshnessBadge` (status/lag to tone), `Timeline` (step state), `DataTable` (rows/loading/empty).

Also mutated since the shell tests landed (`src/components/shell.test.tsx`, 28 mutants, all killed in a probe run):
`AppShell.tsx` (landmarks, `aria-current`, skip link, slots), `LaunchTile.tsx` and `NavigationContext.tsx` (which link
component is used where).

Not mutated: `Card.tsx`. Its only logic is inline style values (a first run that included it left every style mutant
alive: `background`, `border`, `borderRadius`, `overflow`, the header flex layout). No unit test can decide what a style
looks like, so `Card` is covered **visually, not by Stryker**: the `card` and `datatable` cases of the screenshot suite
(`visual/`, CI job `visual`, see `docs/development/testing.md`) pin its look on both surfaces, and changing its border colour
fails them. Its structure (heading vs node title, header only with a title or actions, padding) is pinned by
`shell.test.tsx`. CSS files are never mutated; the same screenshots are what pin the shell, `KpiStat` and `Timeline` sheets.

Static mutants (module-level tables evaluated once at import: `STATUS_TONE`, `TONE_VARS`, `CHART_TONE_COLOR`,
`STATE_GLYPH`, the geometry constants) are ignored (`ignoreStatic`).

## CI

| Where | What | Gate |
|---|---|---|
| `ci.yml` job `mutation`, every pull request | `npx stryker run --incremental`, restoring `reports/stryker-incremental.json` from this branch's cache, else develop's; uploads the HTML report | score below `thresholds.break` fails; 30-minute timeout |
| `mutation-weekly.yml`, Sundays 05:00 UTC and on demand | `npx stryker run --force` on develop, saves the result under the develop cache key | `thresholds.break`; a scheduled failure opens the `harness:red` issue |

No sharding: the first PR run (cold cache, every mutant) took 14 minutes on one GitHub runner, same 84.25. Shard (matrix over `mutate` globs, one incremental cache per shard, a job summing only the
files each shard owns from the shard JSON reports) once a cold run nears 25 minutes.

## Score

thresholds: high 90, low 75, **break 84** (the measured score, floored; never lower it).

Measured on 2026-12-19 (`npx stryker run --force`): 1003 mutants, 75 static ignored, 844 killed, 1 timeout, 158
survived, 0 without coverage: **84.25**.

| File | Score | Killed (+timeout) | Survived |
|---|---|---|---|
| `src/components/chartCommon.ts` | 100 | 27 | 0 |
| `src/components/Timeline.tsx` | 96.61 | 57 | 2 |
| `src/components/KpiStat.tsx` | 96.20 | 152 | 6 |
| `src/hooks/useFetch.ts` | 95.93 | 118 | 5 |
| `src/components/FreshnessBadge.tsx` | 95.59 | 65 | 3 |
| `src/utils/format.ts` | 94.68 | 89 | 5 |
| `src/components/LineChart.tsx` | 79.29 | 111 | 29 |
| `src/components/StatusPill.tsx` | 72.00 | 18 | 7 |
| `src/components/FunnelChart.tsx` | 71.74 | 98 (+1) | 39 |
| `src/components/BarChart.tsx` | 70.43 | 81 | 34 |
| `src/components/DataTable.tsx` | 50.00 | 28 | 28 |

History: 45.69 with every `.tsx` mutated and the wave-1 tests; 82.35 with the scope above, the second `useFetch`
model, the geometry/tone/timeline properties and the fixed Stryker seed; 84.25 after killing the cheap survivors
(threshold bounds generated ON the value, threshold equal to the lag, `FetchError.name`, idle start with a `null`
url or `enabled: false`, `formatDuration(60)`, `formatInstant`'s short form, a non-number `KpiStat` value, a titled
vertical bar chart, the line chart's vertical spread).

## Survivors, by class

- **Inline style literals (126)**: `style={{ fontSize: "var(--wh-font-size-xs)", ... }}` objects and their strings in
  the charts, `DataTable`, `StatusPill`. Presentation; no unit test reads CSS, and pinning every literal would
  restate the markup. The rendered result of the shared ones is pinned by the screenshot suite (`visual/`), which is the
  check for these survivors; a changed colour or size there fails the `visual` job. The colors that carry meaning are asserted (tone tokens of `StatusPill`, `FreshnessBadge`,
  `KpiStat`, `Timeline`, chart fills), so the survivors here are layout and typography only.
- **React keys (8)**: `` key={`${label}-${i}`} `` → ``` `` ```. Keys never reach the DOM; with stable inputs an
  empty key renders the same tree.
- **Equivalent mutants (23)**:

| File:line | Mutator | Why it cannot be killed |
|---|---|---|
| `useFetch.ts:139`, `:148` | `id !== requestId.current` → `false` | every newer request aborts the older one first (in `run()`, and on a url change), so `controller.signal.aborted` already rejects every superseded answer |
| `useFetch.ts:116` | `++requestId.current` → `--` | ids stay unique; only equality is compared |
| `useFetch.ts:177` | `interval !== undefined` → `true` in `stop()` | `clearInterval(undefined)` is a no-op |
| `useFetch.ts:201` | `if (pauseWhenHidden)` → `true` in cleanup | removing a listener that was never added is a no-op |
| `format.ts:27`, `:39`, `:49`, `:58` | `value == null` → `false` | `Number.isFinite(null/undefined)` is false, so the second half returns the dash anyway |
| `format.ts:22` | `/^-0(\.0)?$/` → `/-0(\.0)?$/` | a grouped en-US number never contains `-0` except as the whole string |
| `KpiStat.tsx:89-92` (4) | `t.x != null` → `true` | `value > undefined` and `value < undefined` are false |
| `KpiStat.tsx:116` | `typeof value === "number"` → `true` | `Number.isFinite` of a non-number is false |
| `KpiStat.tsx:188` | `value > 0` → `>=` | `value === 0` is handled first (`flat`) |
| `FreshnessBadge.tsx:19` | `lagSeconds === null` → `false` | `Number.isFinite(null)` is false |
| `FreshnessBadge.tsx:21` | `badgeStyle("neutral")` → `badgeStyle("")` | the function's fallback branch is the neutral tone |
| `FunnelChart.tsx:98` (2) | `scaleBase <= 0` → `false` / `<` | with `scaleBase` 0 the ratio is NaN, the clamp keeps it NaN, `ratio > 0` is false: width 0 either way |
| `BarChart.tsx:91` | `plot = null` block emptied | `plot` is already `null` |
| `StatusPill.tsx:129` | default `size = "md"` → `""` | any value but `"sm"` renders md |
| `Timeline.tsx:95` | default `orientation = "vertical"` → `""` | both give no orientation class |

- **Cosmetic, not killed (1)**: `FunnelChart.tsx:141`, leak label `y = gap middle + 4` → `- 4` (text baseline nudge; both
  stay between the two stages, which is what the property asserts).

## Pitfalls handled (would hide or slow every property test)

- `@fast-check/vitest` names a `test.prop` "`<label> (with seed=<seed>)`". With a random seed the name differs between
  Stryker's dry run and each mutant run, Stryker's per-test filter matches nothing, and every `test.prop` is silently
  skipped. `src/test/fc.ts` fixes the seed (`STRYKER_SEED`) whenever `STRYKER_MUTATOR_WORKER` is set (Stryker sets it
  in its workers); the JSON report lists the property tests as killers (the `LineChart` and `FunnelChart` geometry
  properties kill about 100 mutants each).
- Under Stryker the default case count is `STRYKER_RUNS` (100, fast-check's own default) instead of 200: a surviving
  mutant re-runs every property that covers it to the end, so the count multiplies the whole run. `FC_RUNS` still
  wins when set, and `npm test` (200), `prop-fuzz` (2000) and the nightly (50000) are unchanged. The `modelCoverage`
  checks still run at 100.
- The model tests use plain `it` + `await fc.assert(...)`: fast-check 5 returns a Promise even for a sync property,
  and the generator-coverage check must run after it.
