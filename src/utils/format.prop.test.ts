import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import {
  NO_VALUE,
  formatCompact,
  formatDuration,
  formatInstant,
  formatNumber,
  formatPercent,
  secondsSince,
} from "./format";
import { formatChartValue } from "../components/chartCommon";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

const finite = fc.double({ noNaN: true, noDefaultInfinity: true });
const nonFinite = fc.constantFrom(
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
);
const missing = fc.constantFrom<null | undefined | number>(
  null,
  undefined,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
);

const unGroup = (s: string): number => Number(s.replaceAll(",", ""));

describe("formatNumber / formatPercent / formatCompact", () => {
  it.prop([missing], params)("no reading renders NO_VALUE, never 0", (v) => {
    expect(formatNumber(v)).toBe(NO_VALUE);
    expect(formatPercent(v)).toBe(NO_VALUE);
    expect(formatCompact(v)).toBe(NO_VALUE);
  }, PROP_TIMEOUT_MS);

  it.prop([finite], params)(
    "formatNumber is grouped, parses back within its rounding, never NaN",
    (v) => {
      const s = formatNumber(v);
      expect(s).toMatch(/^-?\d{1,3}(,\d{3})*(\.\d)?$/);
      expect(s.includes(".")).toBe(!Number.isInteger(v));
      const back = unGroup(s);
      expect(Math.abs(back - v)).toBeLessThanOrEqual(0.05 + 1e-9 * Math.abs(v));
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([finite], params)(
    "formatNumber never renders a negative zero",
    (v) => {
      expect(formatNumber(v)).not.toMatch(/^-0(\.0)?$/);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([finite], params)("formatPercent is formatNumber plus %", (v) => {
    expect(formatPercent(v)).toBe(`${formatNumber(v)}%`);
  }, PROP_TIMEOUT_MS);

  it.prop([finite], params)(
    "the two chart/number formatters agree (they were deduplicated once)",
    (v) => {
      expect(formatChartValue(v)).toBe(formatNumber(v));
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([nonFinite], params)("formatChartValue maps non-finite to NO_VALUE", (v) => {
    expect(formatChartValue(v)).toBe(NO_VALUE);
  }, PROP_TIMEOUT_MS);

  it.prop([finite], params)(
    "formatCompact is non-empty, NaN-free and no negative zero",
    (v) => {
      const s = formatCompact(v);
      expect(s.length).toBeGreaterThan(0);
      expect(s).not.toMatch(/NaN|Infinity/);
      expect(s).not.toMatch(/^-0[A-Z]?$/);
    },
    PROP_TIMEOUT_MS,
  );
});

/** Seconds a formatDuration string stands for, plus its display unit size. */
function parseDuration(s: string): { seconds: number; unit: number } {
  const m = /^(\d+)(s|m|h|d)(?: (\d{2})(m|h))?$/.exec(s);
  if (!m) throw new Error(`unparseable duration: ${s}`);
  const mult = { s: 1, m: 60, h: 3600, d: 86400 } as const;
  const major = Number(m[1]) * mult[m[2] as keyof typeof mult];
  const minor = m[3] ? Number(m[3]) * mult[m[4] as keyof typeof mult] : 0;
  if (m[3]) {
    // sub-unit field must be a legal remainder: <60m after h, <24h after d.
    const limit = m[4] === "m" ? 60 : 24;
    expect(Number(m[3])).toBeLessThan(limit);
  }
  const unit = m[4] ? mult[m[4] as keyof typeof mult] : mult[m[2] as keyof typeof mult];
  return { seconds: major + minor, unit };
}

describe("formatDuration", () => {
  const seconds = fc.oneof(
    fc.double({ min: -1e3, max: 1e7, noNaN: true }),
    fc.integer({ min: 0, max: 400_000 }),
    // boundaries where one display unit rolls into the next
    fc.constantFrom(59, 60, 3569, 3570, 3599, 3600, 7170, 86369, 86370, 86399, 86400, 172_799, 172_800),
  );

  it.prop([seconds], params)(
    "is well formed, never carries a full next unit (no '60m', '24h'), and is within half a unit of the input",
    (s) => {
      const out = formatDuration(s);
      const { seconds: shown, unit } = parseDuration(out);
      const clamped = Math.max(0, s);
      expect(Math.abs(shown - clamped)).toBeLessThanOrEqual(unit / 2 + 0.5);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([seconds, seconds], params)("is monotone: longer never reads shorter", (a, b) => {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    expect(parseDuration(formatDuration(lo)).seconds).toBeLessThanOrEqual(
      parseDuration(formatDuration(hi)).seconds,
    );
  }, PROP_TIMEOUT_MS);

  it.prop([missing], params)("no reading renders NO_VALUE", (v) => {
    expect(formatDuration(v)).toBe(NO_VALUE);
  }, PROP_TIMEOUT_MS);
});

describe("formatInstant / secondsSince", () => {
  const iso = fc
    .date({ min: new Date("1971-01-01T00:00:00Z"), max: new Date("2200-01-01T00:00:00Z"), noInvalidDate: true })
    .map((d) => d.toISOString());

  it.prop([iso], params)("a valid instant is rendered, not echoed or 'Invalid Date'", (s) => {
    const out = formatInstant(s);
    expect(out).not.toBe(s);
    expect(out).not.toMatch(/Invalid/);
    expect(out.length).toBeGreaterThan(0);
  }, PROP_TIMEOUT_MS);

  it.prop([fc.string({ unit: "binary" })], params)(
    "never throws; an unparseable string comes back unchanged",
    (s) => {
      const out = formatInstant(s);
      if (s === "") expect(out).toBe(NO_VALUE);
      else if (Number.isNaN(new Date(s).getTime())) expect(out).toBe(s);
      else expect(out).not.toMatch(/Invalid/);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.constantFrom(null, undefined, "")], params)("empty renders NO_VALUE", (v) => {
    expect(formatInstant(v)).toBe(NO_VALUE);
    expect(secondsSince(v)).toBeNull();
  }, PROP_TIMEOUT_MS);

  it.prop([iso, fc.integer({ min: 0, max: 4_102_444_800_000 })], params)(
    "secondsSince is non-negative, exact, and monotone in now",
    (s, now) => {
      const got = secondsSince(s, now);
      expect(got).toBe(Math.max(0, (now - new Date(s).getTime()) / 1000));
      expect(got).toBeGreaterThanOrEqual(0);
      expect(secondsSince(s, now + 1000)!).toBeGreaterThanOrEqual(got!);
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.string({ unit: "binary" }), fc.integer()], params)(
    "secondsSince returns null (not NaN) for an unparseable instant",
    (s, now) => {
      const got = secondsSince(s, now);
      if (s !== "" && Number.isNaN(new Date(s).getTime())) expect(got).toBeNull();
      else if (got !== null) expect(Number.isNaN(got)).toBe(false);
    },
    PROP_TIMEOUT_MS,
  );
});
