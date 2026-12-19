import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { KpiStat } from "./KpiStat";
import type { KpiFormat, KpiState, KpiThreshold, KpiTone } from "./KpiStat";
import { formatCompact, formatDuration, formatNumber, formatPercent, NO_VALUE } from "../utils/format";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

const ACCENT: Record<KpiTone, string> = {
  neutral: "var(--wh-color-accent)",
  progress: "var(--wh-color-status-progress)",
  success: "var(--wh-color-status-success)",
  warning: "var(--wh-color-status-warning)",
  danger: "var(--wh-color-status-danger)",
};

/** Reference oracle for the threshold tone, written from the prop docs: danger beats warning, any bound is strict. */
function expectedThresholdTone(v: number, t: KpiThreshold): KpiTone {
  const above = (b: number | undefined): boolean => b !== undefined && v > b;
  const below = (b: number | undefined): boolean => b !== undefined && v < b;
  if (above(t.dangerAbove) || below(t.dangerBelow)) return "danger";
  if (above(t.warnAbove) || below(t.warnBelow)) return "warning";
  return "success";
}

const small = fc.integer({ min: -3, max: 3 });
const threshold: fc.Arbitrary<KpiThreshold> = fc.record(
  { warnAbove: small, dangerAbove: small, warnBelow: small, dangerBelow: small },
  { requiredKeys: [] },
);
const tone = fc.constantFrom<KpiTone>("neutral", "progress", "success", "warning", "danger");
const state = fc.constantFrom<KpiState>("ok", "no-data", "unavailable");

function accentOf(container: HTMLElement): string {
  return container.querySelector<HTMLElement>(".wh-kpi__accent")!.style.getPropertyValue("--wh-kpi-accent");
}

describe("KpiStat: tone, state and rendering (reference oracle)", () => {
  it.prop([small, fc.option(threshold, { nil: undefined }), fc.option(tone, { nil: undefined }), state], params)(
    "accent tone: unavailable is warning; else explicit tone, else the threshold oracle, else neutral",
    (value, t, explicit, st) => {
      const { container, unmount } = render(
        <KpiStat label="L" value={value} threshold={t} tone={explicit} state={st} />,
      );
      const want: KpiTone =
        st === "unavailable" ? "warning" : (explicit ?? (t ? expectedThresholdTone(value, t) : "neutral"));
      expect(accentOf(container)).toBe(ACCENT[want]);
      const tile = container.querySelector(".wh-kpi")!;
      expect(tile.getAttribute("data-state")).toBe(st);
      expect(tile.className).toBe(st === "ok" ? "wh-kpi" : `wh-kpi wh-kpi--${st}`);
      expect(tile.querySelector(".wh-kpi__value")!.textContent).toBe(st === "unavailable" ? NO_VALUE : formatNumber(value));
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  // Values and bounds from {-1, 0, 1}: a value ON a bound is common, so a strict `>` cannot pass for `>=`.
  it.prop(
    [
      fc.constantFrom(-1, 0, 1),
      fc.record(
        {
          warnAbove: fc.constantFrom(-1, 0, 1),
          dangerAbove: fc.constantFrom(-1, 0, 1),
          warnBelow: fc.constantFrom(-1, 0, 1),
          dangerBelow: fc.constantFrom(-1, 0, 1),
        },
        { requiredKeys: [] },
      ),
    ],
    params,
  )("threshold tone equals the oracle, with every bound strict", (value, t) => {
    const { container, unmount } = render(<KpiStat label="L" value={value} threshold={t} />);
    expect(accentOf(container)).toBe(ACCENT[expectedThresholdTone(value, t)]);
    unmount();
  }, PROP_TIMEOUT_MS);

  it.prop([fc.oneof(fc.constant(null), fc.constant(Number.NaN), fc.constant(Infinity)), fc.option(tone, { nil: undefined })], params)(
    "a missing reading is no-data, shows the dash and takes no threshold tone",
    (value, explicit) => {
      const { container, unmount } = render(
        <KpiStat label="L" value={value} tone={explicit} threshold={{ dangerBelow: 1e300 }} />,
      );
      expect(container.querySelector(".wh-kpi")!.getAttribute("data-state")).toBe("no-data");
      expect(container.querySelector(".wh-kpi")!.className).toBe("wh-kpi wh-kpi--no-data");
      expect(container.querySelector(".wh-kpi__value")!.textContent).toBe(NO_VALUE);
      expect(accentOf(container)).toBe(ACCENT[explicit ?? "neutral"]);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.double({ min: -1e9, max: 1e9, noNaN: true }), fc.constantFrom("integer", "percent", "duration", "compact", "custom", undefined)], params)(
    "a numeric value goes through exactly the formatter its `format` names",
    (value, name) => {
      const format: KpiFormat | undefined = name === "custom" ? (v) => `custom:${v}` : name;
      const want =
        name === "percent"
          ? formatPercent(value)
          : name === "duration"
            ? formatDuration(value)
            : name === "compact"
              ? formatCompact(value)
              : name === "custom"
                ? `custom:${value}`
                : formatNumber(value);
      const { container, unmount } = render(<KpiStat label="L" value={value} format={format} />);
      expect(container.querySelector(".wh-kpi__value")!.textContent).toBe(want);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.integer({ min: -50, max: 50 }), fc.constantFrom<"up" | "down">("up", "down"), state], params)(
    "delta: arrow, spoken direction and good/bad class follow the sign and the good direction; only when ok",
    (d, goodDirection, st) => {
      const { container, unmount } = render(
        <KpiStat label="L" value={1} state={st} delta={{ value: d, goodDirection }} />,
      );
      const delta = container.querySelector(".wh-kpi__delta");
      if (st !== "ok") {
        expect(delta).toBeNull();
      } else {
        const dir = d === 0 ? "flat" : (d > 0) === (goodDirection === "up") ? "good" : "bad";
        expect(delta!.className).toBe(`wh-kpi__delta wh-kpi__delta--${dir}`);
        expect(delta!.querySelector("[aria-hidden]")!.textContent).toBe(d === 0 ? "→" : d > 0 ? "↑" : "↓");
        expect(delta!.querySelector(".wh-visually-hidden")!.textContent).toBe(
          d === 0 ? "no change" : d > 0 ? "up" : "down",
        );
        expect(delta!.textContent!.endsWith(formatNumber(Math.abs(d)))).toBe(true);
      }
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.option(fc.string({ minLength: 1, maxLength: 8 }), { nil: undefined }), state], params)(
    "caption: shown when given, replaced by \"no signal\" when unavailable, absent otherwise",
    (caption, st) => {
      const { container, unmount } = render(<KpiStat label="L" value={1} caption={caption} state={st} />);
      const el = container.querySelector(".wh-kpi__caption");
      if (st === "unavailable") expect(el!.textContent).toBe("no signal");
      else if (caption) expect(el!.textContent).toBe(caption);
      else expect(el).toBeNull();
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});
