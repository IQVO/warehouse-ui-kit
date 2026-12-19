import { describe, expect, it } from "vitest";
import { formatChartValue } from "../components/chartCommon";
import { formatCompact, formatDuration, formatInstant, formatNumber } from "./format";

// Regression tests: counterexamples fast-check shrank to (see PBT.md).
describe("formatDuration unit boundaries", () => {
  it.each([
    [59.6, "1m"],
    [60, "1m"],
    [3570, "1h"],
    [3599, "1h"],
    [7170, "2h"],
    [86369, "23h 59m"],
    [86399, "1d"],
    [172799, "2d"],
    [172800, "2d"],
  ])("%is renders %s, never a full next unit", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it("keeps ordinary values unchanged", () => {
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(720)).toBe("12m");
    expect(formatDuration(11040)).toBe("3h 04m");
    expect(formatDuration(194400)).toBe("2d 06h");
  });
});

describe("negative zero", () => {
  it.each([-0, -0.04, -0.0001])("%s renders without a sign", (v) => {
    expect(formatNumber(v)).toBe(Object.is(v, -0) ? "0" : "0.0");
    expect(formatChartValue(v)).toBe(formatNumber(v));
    expect(formatCompact(v)).toBe("0");
  });

  it("keeps the sign of a real negative", () => {
    expect(formatNumber(-0.05)).toBe("-0.1");
    expect(formatNumber(-3)).toBe("-3");
  });
});

describe("formatInstant", () => {
  // Short month, day and a 2-digit time: never the long default "12/19/2026, 7:05:09 AM".
  it("renders month-day and hour:minute only", () => {
    expect(formatInstant("2026-03-04T05:06:07Z")).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}( [AP]M)?$/);
  });
});
