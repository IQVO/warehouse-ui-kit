import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { BarChart } from "./BarChart";
import { FunnelChart } from "./FunnelChart";
import { LineChart } from "./LineChart";
import { CHART_TONE_COLOR, formatChartValue, NO_VALUE } from "./chartCommon";
import type { ChartDatum, ChartTone } from "./chartCommon";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

/* Geometry specifications of the three SVG charts, stated as relations (rows evenly spaced, bars proportional to
 * value / max with a 2-unit visibility floor, the largest value fills the track, higher value = higher point, ...)
 * rather than as the components' coordinates. Values are small integers so the arithmetic is exact. Finite values
 * only: charts.prop.test.tsx covers NaN/Infinity. */

const params = fcParams();
const W = 320; // every chart draws in a 320-unit-wide user space (BarChart/LineChart/FunnelChart docs)
const EPS = 1e-9;

const label = fc.string({ unit: fc.constantFrom("a", "b", "W", " ", "é"), maxLength: 20 });
const value = fc.oneof(fc.constantFrom(-3, 0, 1, 2), fc.integer({ min: -10, max: 1000 }));
const series = (minLength: number) => fc.array(fc.record({ label, value }), { minLength, maxLength: 9 });
const tone = fc.option(fc.constantFrom<ChartTone>("neutral", "accent", "success", "warning", "danger"), {
  nil: undefined,
});
const title = fc.option(fc.constantFrom("Orders", "Q"), { nil: undefined });

const num = (el: Element | null | undefined, attr: string): number => Number(el!.getAttribute(attr));
const viewBox = (svg: Element): number[] => svg.getAttribute("viewBox")!.split(" ").map(Number);
const truncatedFrom = (shown: string, full: string, max: number): boolean =>
  full.length <= max ? shown === full : shown.length === max && shown === `${full.slice(0, max - 1)}…`;
const fill = (el: Element): string => (el as SVGElement).style.fill;
const maxPositive = (d: ChartDatum[]): number => Math.max(0, ...d.map((x) => x.value));

function expectFrame(container: HTMLElement, t: string | undefined, kind: string): Element {
  const svg = container.querySelector("svg")!;
  expect(svg.getAttribute("aria-label")).toBe(t ? `${t} ${kind} chart` : `${kind[0]!.toUpperCase()}${kind.slice(1)} chart`);
  const caption = container.querySelector("figcaption");
  if (t) expect(caption!.textContent).toBe(t);
  else expect(caption).toBeNull();
  expect(viewBox(svg).slice(0, 3)).toEqual([0, 0, W]);
  return svg;
}

describe("BarChart geometry", () => {
  it.prop([series(1), tone, title], params)(
    "horizontal: evenly spaced rows, one shared track, bars proportional to value/max (>= 2 when > 0)",
    (data, t, ttl) => {
      const { container, unmount } = render(<BarChart data={data} tone={t} title={ttl} />);
      const svg = expectFrame(container, ttl, "bar");
      const h = viewBox(svg)[3]!;
      const max = maxPositive(data);
      const rows = Array.from(svg.querySelectorAll("g"));
      expect(rows).toHaveLength(data.length);
      const track0 = rows[0]!.querySelectorAll("rect")[0]!;
      rows.forEach((g, i) => {
        const d = data[i]!;
        const [labelText, valueText] = Array.from(g.querySelectorAll("text"));
        const [track, bar] = Array.from(g.querySelectorAll("rect"));
        const centre = ((i + 0.5) * h) / data.length;
        expect(g.querySelector("title")!.textContent).toBe(`${d.label}: ${formatChartValue(d.value)}`);
        expect(truncatedFrom(labelText!.textContent!, d.label, 14)).toBe(true);
        expect(valueText!.textContent).toBe(formatChartValue(d.value));
        for (const a of ["x", "width", "height"]) expect(num(track, a)).toBe(num(track0, a));
        expect(num(track, "y") + num(track, "height") / 2).toBeCloseTo(centre, 9);
        expect(num(track, "height")).toBeLessThan(h / data.length);
        expect(num(labelText, "y")).toBeCloseTo(centre, 9);
        expect(num(valueText, "y")).toBeCloseTo(centre, 9);
        expect(num(labelText, "x")).toBeLessThanOrEqual(num(track, "x"));
        expect(num(labelText, "x")).toBeGreaterThan(0);
        expect(num(track, "x") + num(track, "width")).toBeLessThan(num(valueText, "x"));
        expect(num(valueText, "x")).toBeLessThanOrEqual(W);
        expect(fill(track!)).toBe("var(--wh-color-border-subtle)");
        if (d.value > 0) {
          const want = Math.max((num(track, "width") * d.value) / max, 2);
          for (const a of ["x", "y", "height"]) expect(num(bar, a)).toBe(num(track, a));
          expect(Math.abs(num(bar, "width") - want)).toBeLessThan(EPS);
          if (d.value === max) expect(num(bar, "width")).toBe(num(track, "width"));
          expect(fill(bar!)).toBe(CHART_TONE_COLOR[t ?? "accent"]);
        } else {
          expect(bar).toBeUndefined();
        }
      });
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([series(1), fc.option(fc.integer({ min: 0, max: 300 }), { nil: undefined }), tone, title], params)(
    "vertical: bars stand on one baseline in equal slots, the largest is the plot height (>= 40, default 128)",
    (data, height, t, ttl) => {
      const { container, unmount } = render(
        <BarChart data={data} orientation="vertical" height={height} tone={t} title={ttl} />,
      );
      const svg = expectFrame(container, ttl, "bar");
      const viewH = viewBox(svg)[3]!;
      const plotH = Math.max(height ?? 128, 40);
      const max = maxPositive(data);
      const line = svg.querySelector("line")!;
      const base = num(line, "y1");
      expect([num(line, "x1"), num(line, "x2"), num(line, "y2")]).toEqual([0, W, base]);
      expect(base).toBeLessThan(viewH);
      expect(base).toBeGreaterThanOrEqual(plotH);
      const slot = W / data.length;
      const widths = new Set<number>();
      Array.from(svg.querySelectorAll("g")).forEach((g, i) => {
        const d = data[i]!;
        const [valueText, labelText] = Array.from(g.querySelectorAll("text"));
        const bar = g.querySelector("rect");
        const cx = (i + 0.5) * slot;
        expect(num(valueText, "x")).toBeCloseTo(cx, 9);
        expect(num(labelText, "x")).toBeCloseTo(cx, 9);
        expect(valueText!.textContent).toBe(formatChartValue(d.value));
        expect(truncatedFrom(labelText!.textContent!, d.label, Math.max(3, Math.floor(slot / 5.5)))).toBe(true);
        expect(num(labelText, "y")).toBeGreaterThan(base);
        expect(num(labelText, "y")).toBeLessThanOrEqual(viewH);
        expect(g.querySelector("title")!.textContent).toBe(`${d.label}: ${formatChartValue(d.value)}`);
        if (d.value > 0) {
          const bh = num(bar, "height");
          expect(Math.abs(bh - Math.max((plotH * d.value) / max, 2))).toBeLessThan(EPS);
          expect(num(bar, "y") + bh).toBeCloseTo(base, 9);
          expect(num(bar, "y")).toBeGreaterThanOrEqual(0);
          expect(num(bar, "x") + num(bar, "width") / 2).toBeCloseTo(cx, 9);
          expect(num(bar, "width")).toBeLessThanOrEqual(Math.min(slot, 36));
          expect(num(valueText, "y")).toBeLessThan(num(bar, "y"));
          expect(fill(bar!)).toBe(CHART_TONE_COLOR[t ?? "accent"]);
          widths.add(num(bar, "width"));
        } else {
          expect(bar).toBeNull();
          expect(num(valueText, "y")).toBeLessThan(base);
        }
      });
      expect(widths.size).toBeLessThanOrEqual(1);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("LineChart geometry", () => {
  const threshold = fc.option(
    fc.record({
      value: fc.integer({ min: -20, max: 1200 }),
      label: fc.option(fc.constantFrom("SLA", "max"), { nil: undefined }),
      tone: tone,
    }),
    { nil: undefined },
  );

  it.prop([series(1), fc.option(fc.integer({ min: 0, max: 200 }), { nil: undefined }), threshold, tone], params)(
    "points are evenly spaced left to right, a higher value is drawn higher, all inside the plot",
    (data, height, th, t) => {
      const { container, unmount } = render(
        <LineChart data={data} height={height} threshold={th} tone={t} />,
      );
      const svg = expectFrame(container, undefined, "line");
      const plotH = Math.max(height ?? 88, 32);
      const viewH = viewBox(svg)[3]!;
      expect(viewH).toBeGreaterThan(plotH);
      const n = data.length;
      const color = CHART_TONE_COLOR[t ?? "accent"];
      const hits = Array.from(svg.querySelectorAll("circle")).filter((c) => c.getAttribute("r") === "6");
      expect(hits).toHaveLength(n);
      const xs = hits.map((c) => num(c, "cx"));
      const ys = hits.map((c) => num(c, "cy"));
      hits.forEach((c, i) =>
        expect(c.querySelector("title")!.textContent).toBe(`${data[i]!.label}: ${formatChartValue(data[i]!.value)}`),
      );
      if (n === 1) expect(xs[0]).toBe(W / 2);
      else {
        expect(xs[0]! + xs[n - 1]!).toBeCloseTo(W, 9);
        expect(xs[0]).toBeGreaterThanOrEqual(0);
        expect(xs[0]).toBeLessThan(10);
        for (let i = 1; i < n; i++) expect(xs[i]! - xs[i - 1]!).toBeCloseTo((xs[n - 1]! - xs[0]!) / (n - 1), 9);
      }
      for (const y of ys) {
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(plotH);
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const [a, b] = [data[i]!.value, data[j]!.value];
          if (a > b) expect(ys[i]).toBeLessThan(ys[j]!);
          if (a === b) expect(ys[i]).toBe(ys[j]);
        }
      const domain = [...data.map((d) => d.value), ...(th ? [th.value] : [])];
      if (Math.min(...domain) === Math.max(...domain)) for (const y of ys) expect(y).toBeCloseTo(plotH / 2, 9);
      // the series' own range uses most of the plot height (not squeezed into a sliver)
      const lo = Math.min(...data.map((d) => d.value));
      const hi = Math.max(...data.map((d) => d.value));
      if (!th && hi > lo) expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(plotH / 2);
      // the last reading gets the visible dot
      const dot = Array.from(svg.querySelectorAll("circle")).find((c) => c.getAttribute("r") === "2.5")!;
      expect([num(dot, "cx"), num(dot, "cy")]).toEqual([xs[n - 1], ys[n - 1]]);
      expect(fill(dot)).toBe(color);
      const line = svg.querySelector("polyline");
      const area = svg.querySelector("path");
      if (n >= 2) {
        expect(line!.getAttribute("points")).toBe(xs.map((x, i) => `${x},${ys[i]}`).join(" "));
        expect((line as SVGElement).style.stroke).toBe(color);
        expect(area!.getAttribute("d")).toBe(
          `M ${xs[0]},${plotH} L ${xs.map((x, i) => `${x},${ys[i]}`).join(" L ")} L ${xs[n - 1]},${plotH} Z`,
        );
        expect(fill(area!)).toBe(color);
      } else {
        expect(line).toBeNull();
        expect(area).toBeNull();
      }
      // axis labels: first (left) and last (right) under the plot
      const axis = Array.from(svg.querySelectorAll("svg > text"));
      expect(axis).toHaveLength(n >= 2 ? 2 : 1);
      expect(truncatedFrom(axis[0]!.textContent!, data[0]!.label, 12)).toBe(true);
      expect(num(axis[0], "x")).toBe(xs[0]! - (n === 1 ? W / 2 - 3 : 0));
      for (const a of axis) {
        expect(num(a, "y")).toBeGreaterThan(plotH);
        expect(num(a, "y")).toBeLessThanOrEqual(viewH);
      }
      if (n >= 2) {
        expect(truncatedFrom(axis[1]!.textContent!, data[n - 1]!.label, 12)).toBe(true);
        expect(num(axis[1], "x")).toBeCloseTo(xs[n - 1]!, 9);
        expect(axis[1]!.getAttribute("text-anchor")).toBe("end");
      }
      // threshold: a full-width dashed line placed on the same value scale as the points
      const g = svg.querySelector("g");
      if (!th) expect(g).toBeNull();
      else {
        const tl = g!.querySelector("line")!;
        const ty = num(tl, "y1");
        expect([num(tl, "x1"), num(tl, "x2"), num(tl, "y2")]).toEqual([0, W, ty]);
        expect((tl as SVGElement).style.stroke).toBe(CHART_TONE_COLOR[th.tone ?? "warning"]);
        data.forEach((d, i) => {
          if (th.value > d.value) expect(ty).toBeLessThan(ys[i]!);
          if (th.value < d.value) expect(ty).toBeGreaterThan(ys[i]!);
          if (th.value === d.value) expect(ty).toBe(ys[i]);
        });
        const tlabel = g!.querySelector("text");
        if (!th.label) expect(tlabel).toBeNull();
        else {
          expect(tlabel!.textContent).toBe(th.label);
          expect(num(tlabel, "x")).toBe(W);
          expect(num(tlabel, "y")).toBeGreaterThanOrEqual(8);
          expect(num(tlabel, "y")).toBeLessThanOrEqual(Math.max(ty, 8));
          if (ty >= 11) expect(num(tlabel, "y")).toBe(ty - 3);
          expect(fill(tlabel!)).toBe(CHART_TONE_COLOR[th.tone ?? "warning"]);
        }
      }
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("FunnelChart geometry", () => {
  it.prop([series(1), tone, title], params)(
    "stages evenly spaced, bars centred and proportional to the largest stage, connectors join neighbours, " +
      "leak = drop between neighbours, conversion = stage / entry",
    (stages, t, ttl) => {
      const { container, unmount } = render(<FunnelChart stages={stages} tone={t} title={ttl} />);
      const svg = expectFrame(container, ttl, "funnel");
      const viewH = viewBox(svg)[3]!;
      const max = maxPositive(stages);
      const entry = stages[0]!.value;
      const color = CHART_TONE_COLOR[t ?? "accent"];
      const groups = Array.from(svg.querySelectorAll("g"));
      const tracks = groups.map((g) => g.querySelectorAll("rect")[0]!);
      const tr0 = tracks[0]!;
      const centre = num(tr0, "x") + num(tr0, "width") / 2;
      const pitch = stages.length > 1 ? num(tracks[1], "y") - num(tr0, "y") : 0;
      expect(num(tr0, "y")).toBe(0);
      expect(num(tracks.at(-1), "y") + num(tr0, "height")).toBe(viewH);
      const widths: number[] = [];
      groups.forEach((g, i) => {
        const s = stages[i]!;
        const track = tracks[i]!;
        const bar = g.querySelectorAll("rect")[1];
        const [labelText, valueText, pctText] = Array.from(g.querySelectorAll("text"));
        expect(g.querySelector("title")!.textContent).toBe(`${s.label}: ${formatChartValue(s.value)}`);
        for (const a of ["x", "width", "height"]) expect(num(track, a)).toBe(num(tr0, a));
        expect(num(track, "y")).toBe(i * pitch);
        const mid = num(track, "y") + num(track, "height") / 2;
        for (const el of [labelText, valueText, pctText]) expect(num(el, "y")).toBe(mid);
        expect(num(labelText, "x")).toBeLessThan(num(track, "x"));
        expect(num(track, "x") + num(track, "width")).toBeLessThan(num(valueText, "x"));
        expect(num(valueText, "x")).toBeLessThan(num(pctText, "x"));
        expect(num(pctText, "x")).toBe(W);
        expect(truncatedFrom(labelText!.textContent!, s.label, 15)).toBe(true);
        expect(valueText!.textContent).toBe(formatChartValue(s.value));
        expect(pctText!.textContent).toBe(entry > 0 ? `${((s.value / entry) * 100).toFixed(1)}%` : NO_VALUE);
        if (s.value > 0) {
          const w = num(bar, "width");
          expect(Math.abs(w - Math.max((num(track, "width") * s.value) / max, 2))).toBeLessThan(EPS);
          expect(num(bar, "x") + w / 2).toBeCloseTo(centre, 9);
          for (const a of ["y", "height"]) expect(num(bar, a)).toBe(num(track, a));
          expect(fill(bar!)).toBe(color);
          widths.push(w);
        } else {
          expect(bar).toBeUndefined();
          widths.push(0);
        }
      });
      if (stages.length > 1) expect(pitch).toBeGreaterThan(num(tr0, "height"));
      // connectors: a trapezoid from the bottom of stage i (its width) to the top of stage i+1 (its width)
      const polys = Array.from(svg.querySelectorAll("polygon"));
      expect(polys).toHaveLength(stages.length - 1);
      polys.forEach((p, i) => {
        const pts = p.getAttribute("points")!.split(" ").map((xy) => xy.split(",").map(Number));
        const bottomA = num(tracks[i], "y") + num(tr0, "height");
        const topB = num(tracks[i + 1], "y");
        expect(pts.map(([, y]) => y)).toEqual([bottomA, bottomA, topB, topB]);
        expect(pts[1]![0]! - pts[0]![0]!).toBeCloseTo(widths[i]!, 9);
        expect(pts[2]![0]! - pts[3]![0]!).toBeCloseTo(widths[i + 1]!, 9);
        for (const [x] of pts) expect(Math.abs(x! - centre)).toBeLessThanOrEqual(num(tr0, "width") / 2 + EPS);
        expect(pts[0]![0]! + pts[1]![0]!).toBeCloseTo(2 * centre, 9);
        expect(fill(p)).toBe(color);
      });
      // leak labels: one per positive drop, between the two stages
      const leaks = Array.from(svg.querySelectorAll("svg > text"));
      const drops = stages.slice(0, -1).flatMap((s, i) => {
        const drop = s.value - stages[i + 1]!.value;
        return drop > 0 ? [{ i, drop, prev: s.value }] : [];
      });
      expect(leaks).toHaveLength(drops.length);
      drops.forEach(({ i, drop, prev }, k) => {
        const leak = leaks[k]!;
        const pct = prev > 0 ? `${((drop / prev) * 100).toFixed(1)}%` : NO_VALUE;
        expect(leak.textContent).toBe(`−${formatChartValue(drop)} (${pct})`);
        expect(num(leak, "x")).toBe(centre);
        expect(num(leak, "y")).toBeGreaterThan(num(tracks[i], "y") + num(tr0, "height"));
        expect(num(leak, "y")).toBeLessThan(num(tracks[i + 1], "y") + num(tr0, "height"));
        expect(fill(leak)).toBe(CHART_TONE_COLOR.danger);
      });
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});
