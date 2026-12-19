# Property-based tests

> Fleet rule: `.claude/rules/fleet/property-and-fuzz-testing.md` (TypeScript: `fast-check` with `@fast-check/vitest`).
> Run: `npm run test:prop` (or `make prop`, 2000 cases). They also run inside `npm test` at the default 200 cases.

- Files: `*.prop.test.ts(x)` next to the code, same vitest project as the unit tests (jsdom, no network).
- Case count: `FC_RUNS` (default 200; CI job `prop-fuzz` uses 2000; `.github/workflows/fuzz-nightly.yml` uses 50000 daily and on `workflow_dispatch`). Helper: `src/test/fc.ts`.
- Failure output carries fast-check's `seed` and the shrunk counterexample; replay with `FC_SEED=<seed> FC_RUNS=<n> npm run test:prop`.
- A failure in the nightly run opens/comments the `harness:red` issue (job `fuzz`) and uploads the vitest log; it never blocks a PR.

## Running at nightly depth (FC_RUNS=50000): memory and time

The nightly's first 50000-case run crashed (`node::OOMErrorHandler`, `Worker exited unexpectedly with signal SIGABRT` in `components.prop.test.tsx`). Two causes, both fixed without touching a generator, oracle or `numRuns` (every property still runs `FC_RUNS` cases; there is no cap):

1. **Heap grew linearly with `FC_RUNS` (DataTable).** `DataTable` renders a `<style>` element; jsdom queues a `setImmediate` task per inserted `<style>` and that task keeps the whole detached subtree alive. A synchronous property never returns to the event loop between cases, so every rendered tree (about 140 KB for 10 rows) stays until the property ends. `unmount()`, RTL `cleanup()` and `container.remove()` do not release it (measured: 1000 renders, heap 43 → 182 MB, then back to 47 MB after one `setImmediate` tick). Fix: `src/test/renderOnce.ts` renders, checks, cleans up in `finally` and yields one macrotask; the two DataTable properties use it. **Any new property over a component that renders `<style>` must use `renderOnce`** (components without `<style>` do not leak: `@fast-check/vitest` runs the `afterEach(cleanup)` hooks after every case).
2. **The pure properties timed out at depth.** `format.prop.test.ts` and `chartCommon.prop.test.ts` did not pass `PROP_TIMEOUT_MS`, so at 50000 cases they hit vitest's default 5 s test timeout (`TestTimeoutError`, not a counterexample). All `it.prop` calls now pass it.

| Run | Before | After |
|---|---|---|
| `components.prop.test.tsx`, max RSS, FC_RUNS=2000 / 10000 | 0.80 GB / 2.89 GB (linear; ~14 GB extrapolated at 50000) | flat |
| DataTable properties at 4000, max RSS | 1.40 GB | 0.48 GB |
| DataTable properties at 50000 with `--max-old-space-size=2048` | heap OOM + SIGABRT after 52 s (the CI signature) | passes (full run below) |
| `FC_RUNS=50000 npm run test:prop` (all 5 files, 39 tests), max RSS / wall | n/a (aborted) | 0.51 GB / 22.6 min on a local macOS machine |

Memory check when touching a render property: `FC_RUNS=4000 /usr/bin/time -l npx vitest run <file>`; max RSS must stay near 0.5 GB and not grow when `FC_RUNS` doubles.

## Properties

| File | Property |
|---|---|
| `src/utils/format.prop.test.ts` | `formatNumber/Percent/Compact/Duration/Instant`, `secondsSince`: no reading (null/undefined/NaN/±Inf) renders `NO_VALUE`, never 0; `formatNumber` output is grouped, has exactly one decimal iff non-integer, parses back within its rounding, never `-0`/`-0.0`; `formatPercent = formatNumber + "%"`; `formatChartValue == formatNumber` (the two deduplicated implementations cannot drift); `formatDuration` is well formed, never shows a full next unit (`60m`, `24h`), is within half a display unit of the input and monotone; `formatInstant` never throws, echoes an unparseable string unchanged, never prints "Invalid Date"; `secondsSince` is exact, ≥ 0, monotone in `now`, `null` (never NaN) for unparseable input |
| `src/components/chartCommon.prop.test.ts` | `safeValue` finite and idempotent; `maxOf` finite, ≥ 0, ≥ every finite value, one of them or the 0 floor, permutation invariant; `ratioOfMax` in [0,1] and never NaN for any value/finite max, monotone in value, 0 when max ≤ 0; `truncateLabel` never exceeds `maxChars`, identity when it fits, prefix + `…` otherwise, idempotent |
| `src/components/charts.prop.test.tsx` | `BarChart` (both orientations), `LineChart` (any threshold/height), `FunnelChart` render any `ChartDatum[]` (incl. NaN, ±Infinity, ±MAX_VALUE, subnormals) with no `NaN`/`Infinity`/`undefined` in any SVG attribute; empty series ⇔ empty state, non-empty ⇔ `<svg>` |
| `src/components/components.prop.test.tsx` | `StatusPill`: any status string (incl. `toString`, `__proto__`) renders, echoes the status, resolves to one of five tones, explicit `tone` wins, tone independent of `size`. `FreshnessBadge`: any lag (NaN/±Inf included) never prints NaN/Infinity; non-finite reads as "freshness unknown". `KpiStat`: number-or-null readings never print NaN/Infinity; null / non-finite / `unavailable` render the dash; a finite reading, zero included, never does. `DataTable`: one body row per input row in order, empty state iff no rows, `loadingRowCount` skeleton rows and none of the data while loading |
| `src/hooks/useFetch.prop.test.tsx` | Any non-null JSON payload round-trips to `data`; any non-2xx status becomes a `FetchError` with that status and the url and no data; a non-Error rejection is wrapped (status null), never thrown. **Model-based** (`fc.commands` + `asyncModelRun`; refetch / settle any pending request in any order with ok-http-network outcomes / change url): state equals the model after every step, so only the latest request for the current url can land, a failed refresh keeps the last good data and sets `stale`, the first load is `loading` and later ones `refreshing`, never both, `loading ⇒ data === null`, `refreshing ⇒ data !== null`, `lastUpdatedAt` set iff data set |

Each property was mutation-checked (break the code under test, see it fail and shrink, revert): 14 of 16 mutants killed; the two survivors are equivalent (below).

| Mutation | Killed by (shrunk counterexample) |
|---|---|
| `useFetch`: success lands without the request-id guard | `refetch, settle(pending #0, ok)` |
| `useFetch`: failed refresh blanks `data` | `settle(ok), refetch, settle(pending #0, http 404)` |
| `useFetch`: background refresh sets `loading` instead of `refreshing` | `settle(ok), refetch` |
| `formatNumber`: 2 decimals | `-5e-324` |
| `formatDuration`: no clamp at 0 | `-0.5000000000000001` |
| `secondsSince`: no clamp at 0 | `["1971-01-01T00:00:00.000Z", 0]` |
| `formatInstant`: unparseable → dash instead of echo | `"\u0000"` |
| `ratioOfMax`: no lower clamp | `(-5e-324, 5e-324)` |
| `maxOf`: skips `safeValue` | `[{value: Infinity}]` |
| `truncateLabel`: off by one | `("  ", 1)` |
| `BarChart`: raw ratio instead of `ratioOfMax` | `[{value: Infinity}]` |
| `DataTable`: drops the first row | one row |
| `KpiStat`: `unavailable` still shows the value | `(0, undefined, "unavailable")` |
| `StatusPill`: `tone` prop ignored | `("", "success")` |

Equivalent mutants (not killable): `useFetch` catch path without `id !== requestId.current` (a superseded request is always aborted first, so `controller.signal.aborted` already covers it: the id check is defense in depth); `FunnelChart.widthAt` without `safeValue` (NaN → ratio NaN → width 0, ±Infinity → clamped to the same 0/1).

## Not covered, and why

- `useFetch` polling and the `visibilitychange` pause/resume: needs fake timers plus a document visibility model; the example tests in `useFetch.test.tsx` pin the main cases. Next candidate for a second state machine.
- `AppShell`, `Breadcrumbs`, `LaunchTile`, `Timeline`, `NavigationContext`: structural markup/ARIA with no pure logic worth a generator beyond what the example tests pin; no DOM snapshots against random data.
- `FreshnessBadge`'s private `formatLag` differs from `formatDuration` (`1.5h` vs `1h 30m`); only its no-NaN contract is a property.
- Unit tests with real `Intl`/time zones: `formatInstant` output is local-time and locale-fixed to `en-US`; the properties assert shape and fall-through, not an exact string.

## Findings (all fixed, each in its own commit with the shrunk counterexample as an example-based regression test)

1. `formatDuration` rounded the remainder separately: `86399 s → "23h 60m"`, `172799 s → "1d 24h"`, `3599 s → "60m"`. Now rounds once from the total.
2. `formatNumber` / `formatCompact` / `formatChartValue` rendered `-0` and `-0.0` (Intl keeps the sign of values that round to zero, e.g. `-0.04`). Sign dropped for those.
3. `LineChart` emitted `NaN` `cy`/`points`: a flat series ≥ 2^54 (`value − 1 === value`, 0/0) and a series spanning ±`Number.MAX_VALUE` (span overflows to Infinity). Span now measured in quarter-units.
4. `StatusPill` threw while rendering for a status named like an `Object.prototype` member (`toString`, `constructor`, `__proto__`…): the tone lookup returned a function. Now own keys only.
5. `FreshnessBadge` printed `NaNs behind` / `Infinityh behind` (green badge) for a non-finite lag. Now "freshness unknown".
6. `KpiStat` rendered the words `NaN` / `Infinity` for a non-finite number value (it skipped the formatters and handed the number to React). Now the dash and `data-state="no-data"`, same as `null`.

Behavior changes in 2, 5 and 6 are visible to consumers but only for inputs the documentation already says are "missing" (`NO_VALUE`); none changes output for a finite, non-zero-rounding reading.

## Observations (not changed)

- `useFetch`: a literal `null` JSON body is indistinguishable from "no data yet" (`data: null`); `loading` is false but a later refetch re-enters `loading` (skeleton flash) because it keys off `data === null`. The model-based test therefore generates non-null payloads.
- `useFetch`: a rejection whose `String(err)` throws (a null-prototype object) would make the catch handler throw inside an unawaited promise and leave `loading` stuck. `fetch` only rejects with `TypeError`/`AbortError`, so it is unreachable in practice; the property generates primitives and Errors only.
- `truncateLabel(label, 0)` returns `"…"` (length 1 > 0). Callers pass 12–15; the property covers `maxChars ≥ 1`.
- `FreshnessBadge` renders a negative lag (clock skew) as `-5s behind` in a green badge; not asserted.
- `fc.date`-based `formatInstant` assertions are time-zone independent; an `IANA` zone matrix is not generated.
