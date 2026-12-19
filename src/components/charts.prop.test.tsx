import { afterEach, describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { cleanup, render } from "@testing-library/react";
import { BarChart } from "./BarChart";
import { FunnelChart } from "./FunnelChart";
import { LineChart } from "./LineChart";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

afterEach(cleanup);

/** Every attribute value on every element: where NaN/Infinity would leak into
 *  SVG geometry. Text content is left alone (labels are arbitrary strings). */
function badAttributes(root: Element): string[] {
  const bad: string[] = [];
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      if (/NaN|Infinity|undefined/.test(attr.value)) {
        bad.push(`${el.tagName}[${attr.name}]=${attr.value}`);
      }
    }
  }
  return bad;
}

// Includes NaN, +-Infinity, +-1.7976931348623157e308 and subnormals: the
// ChartDatum contract says non-finite values are "treated as missing".
const datum = fc.record({ label: fc.string({ maxLength: 40 }), value: fc.double() });
const data = fc.array(datum, { maxLength: 12 });
const tone = fc.constantFrom("neutral", "accent", "success", "warning", "danger");

describe("charts render arbitrary series without leaking NaN/Infinity into geometry", () => {
  it.prop([data, fc.constantFrom("horizontal", "vertical"), tone], params)(
    "BarChart",
    (d, orientation, t) => {
      const { container, unmount } = render(
        <BarChart data={d} orientation={orientation} tone={t} />,
      );
      expect(badAttributes(container)).toEqual([]);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop(
    [
      data,
      fc.option(
        fc.record({ value: fc.double(), label: fc.option(fc.string(), { nil: undefined }) }),
        { nil: undefined },
      ),
      fc.integer({ min: -50, max: 400 }),
    ],
    params,
  )(
    "LineChart (with optional threshold and any height)",
    (d, threshold, height) => {
      const { container, unmount } = render(
        <LineChart data={d} threshold={threshold} height={height} />,
      );
      expect(badAttributes(container)).toEqual([]);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([data, tone], params)(
    "FunnelChart",
    (d, t) => {
      const { container, unmount } = render(<FunnelChart stages={d} tone={t} />);
      expect(badAttributes(container)).toEqual([]);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([data], params)(
    "an empty series renders the empty state, a non-empty one renders an svg",
    (d) => {
      for (const ui of [
        <BarChart key="b" data={d} emptyState="EMPTY" />,
        <LineChart key="l" data={d} emptyState="EMPTY" />,
        <FunnelChart key="f" stages={d} emptyState="EMPTY" />,
      ]) {
        const { container, unmount } = render(ui);
        expect(container.querySelector("svg") !== null).toBe(d.length > 0);
        expect(container.textContent?.includes("EMPTY")).toBe(d.length === 0);
        unmount();
      }
    },
    PROP_TIMEOUT_MS,
  );
});
