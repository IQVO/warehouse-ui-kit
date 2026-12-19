import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { maxOf, ratioOfMax, safeValue, truncateLabel } from "./chartCommon";
import type { ChartDatum } from "./chartCommon";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

const anyDouble = fc.double();
const finiteDouble = fc.double({ noNaN: true, noDefaultInfinity: true });
const datum = fc.record({ label: fc.string(), value: anyDouble });
const series = fc.array(datum, { maxLength: 30 });

describe("safeValue / maxOf", () => {
  it.prop([anyDouble], params)("safeValue is finite and idempotent", (v) => {
    const s = safeValue(v);
    expect(Number.isFinite(s)).toBe(true);
    expect(safeValue(s)).toBe(s);
    if (Number.isFinite(v)) expect(s).toBe(v);
  }, PROP_TIMEOUT_MS);

  it.prop([series], params)(
    "maxOf is finite, >= 0, >= every finite value, and one of them (or the 0 floor)",
    (data) => {
      const m = maxOf(data);
      expect(Number.isFinite(m)).toBe(true);
      expect(m).toBeGreaterThanOrEqual(0);
      for (const d of data) {
        if (Number.isFinite(d.value)) expect(m).toBeGreaterThanOrEqual(d.value);
      }
      const finiteValues = data.map((d) => d.value).filter(Number.isFinite);
      expect(m === 0 || finiteValues.includes(m)).toBe(true);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([series, fc.integer()], params)(
    "maxOf is invariant under reordering",
    (data, seed) => {
      const shuffled: ChartDatum[] = [...data].sort(
        (a, b) => hash(a.label, seed) - hash(b.label, seed),
      );
      expect(maxOf(shuffled)).toBe(maxOf(data));
    },
    PROP_TIMEOUT_MS,
  );
});

function hash(s: string, seed: number): number {
  let h = seed | 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

describe("ratioOfMax", () => {
  it.prop([anyDouble, finiteDouble], params)(
    "is always a number in [0, 1], never NaN, for any value and any finite max",
    (v, max) => {
      const r = ratioOfMax(v, max);
      expect(Number.isNaN(r)).toBe(false);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([finiteDouble, finiteDouble, finiteDouble], params)(
    "is monotone in value for a fixed max",
    (a, b, max) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      expect(ratioOfMax(lo, max)).toBeLessThanOrEqual(ratioOfMax(hi, max));
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([finiteDouble, fc.double({ max: 0, noNaN: true })], params)(
    "an all-quiet domain (max <= 0) is 0, not NaN",
    (v, max) => {
      expect(ratioOfMax(v, max)).toBe(0);
    },
    PROP_TIMEOUT_MS,
  );
});

describe("truncateLabel", () => {
  const label = fc.string({ unit: "grapheme-ascii", maxLength: 60 });
  const width = fc.integer({ min: 1, max: 40 });

  it.prop([label, width], params)(
    "never exceeds maxChars, is the identity when it fits, keeps a prefix otherwise",
    (s, n) => {
      const out = truncateLabel(s, n);
      expect(out.length).toBeLessThanOrEqual(n);
      if (s.length <= n) {
        expect(out).toBe(s);
      } else {
        expect(out.endsWith("…")).toBe(true);
        expect(s.startsWith(out.slice(0, -1))).toBe(true);
      }
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([label, width], params)("is idempotent", (s, n) => {
    const once = truncateLabel(s, n);
    expect(truncateLabel(once, n)).toBe(once);
  }, PROP_TIMEOUT_MS);
});
