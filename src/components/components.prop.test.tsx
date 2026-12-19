import { afterEach, describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { cleanup, render } from "@testing-library/react";
import { DataTable } from "./DataTable";
import { FreshnessBadge } from "./FreshnessBadge";
import { KpiStat } from "./KpiStat";
import type { KpiFormat } from "./KpiStat";
import { StatusPill } from "./StatusPill";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";
import { renderOnce } from "../test/renderOnce";

const params = fcParams();

afterEach(cleanup);

const TONES = ["neutral", "progress", "success", "warning", "danger"] as const;

// Statuses the backend can send: the documented enum values plus anything
// else, including strings that collide with Object.prototype members.
const KNOWN = ["Received", "Allocated", "Backordered", "CLAIMED", "OffShift", "ACTIVE", "Cancelled"];
const PROTO = ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"];

describe("StatusPill", () => {
  it.prop(
    [fc.oneof(fc.string(), fc.constantFrom(...KNOWN, ...PROTO)), fc.constantFrom("sm", "md")],
    params,
  )(
    "any status string renders, echoes the status, and resolves to a real tone",
    (status, size) => {
      const { container, unmount } = render(<StatusPill status={status} size={size} />);
      const pill = container.querySelector("[data-status]")!;
      expect(pill.getAttribute("data-status")).toBe(status);
      expect(TONES).toContain(pill.getAttribute("data-tone"));
      expect(pill.textContent).toBe(status);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.string(), fc.constantFrom(...TONES)], params)(
    "an explicit tone always wins over the derived one",
    (status, tone) => {
      const { container, unmount } = render(<StatusPill status={status} tone={tone} />);
      expect(container.querySelector("[data-status]")!.getAttribute("data-tone")).toBe(tone);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.string()], params)(
    "the tone for a status does not depend on size",
    (status) => {
      const a = render(<StatusPill status={status} size="sm" />);
      const sm = a.container.querySelector("[data-status]")!.getAttribute("data-tone");
      a.unmount();
      const b = render(<StatusPill status={status} size="md" />);
      expect(b.container.querySelector("[data-status]")!.getAttribute("data-tone")).toBe(sm);
      b.unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("FreshnessBadge", () => {
  it.prop(
    [fc.oneof(fc.constant(null), fc.double()), fc.option(fc.double(), { nil: undefined })],
    params,
  )(
    "never prints NaN/Infinity: an unusable lag reads as unknown",
    (lag, threshold) => {
      const { container, unmount } = render(
        <FreshnessBadge lagSeconds={lag} staleThresholdSeconds={threshold} />,
      );
      expect(container.textContent).not.toMatch(/NaN|Infinity/);
      if (lag === null || !Number.isFinite(lag)) {
        expect(container.textContent).toMatch(/freshness unknown/);
      }
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("KpiStat", () => {
  const format = fc.constantFrom<KpiFormat | undefined>(
    undefined,
    "integer",
    "percent",
    "duration",
    "compact",
  );

  it.prop([fc.oneof(fc.double(), fc.constant(null)), format, fc.constantFrom("ok", "no-data", "unavailable")], params)(
    "a number-or-null reading never renders NaN/Infinity, and null/unavailable render as the dash",
    (value, fmt, state) => {
      const { container, unmount } = render(
        <KpiStat label="L" value={value} format={fmt} state={state} />,
      );
      const shown = container.querySelector(".wh-kpi__value")!.textContent!;
      expect(shown).not.toMatch(/NaN|Infinity/);
      if (value === null || state === "unavailable" || !Number.isFinite(value)) {
        expect(shown).toBe("—");
      }
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.double({ noNaN: true, noDefaultInfinity: true })], params)(
    "a real zero is rendered as a reading, never as the dash",
    (value) => {
      const { container, unmount } = render(<KpiStat label="L" value={value} />);
      expect(container.querySelector(".wh-kpi__value")!.textContent).not.toBe("—");
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("DataTable", () => {
  const rows = fc.uniqueArray(fc.record({ id: fc.uuid(), name: fc.string({ maxLength: 20 }) }), {
    selector: (r) => r.id,
    maxLength: 25,
  });
  const columns = [
    { key: "id", header: "ID", render: (r: { id: string }) => r.id },
    { key: "name", header: "Name", render: (r: { name: string }) => r.name },
  ];

  it.prop([rows], params)(
    "renders exactly one body row per input row, in order; none means the empty state",
    async (rs) => {
      await renderOnce(
        <DataTable columns={columns} rows={rs} rowKey={(r) => r.id} emptyState="EMPTY" />,
        ({ container }) => {
          const bodyRows = Array.from(container.querySelectorAll("tbody tr"));
          if (rs.length === 0) {
            expect(bodyRows).toHaveLength(1);
            expect(bodyRows[0]!.textContent).toBe("EMPTY");
          } else {
            expect(bodyRows.map((tr) => tr.querySelector("td")!.textContent)).toEqual(
              rs.map((r) => r.id),
            );
          }
        },
      );
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([rows, fc.integer({ min: 0, max: 15 })], params)(
    "while loading, shows exactly loadingRowCount skeleton rows and none of the data",
    async (rs, count) => {
      await renderOnce(
        <DataTable columns={columns} rows={rs} rowKey={(r) => r.id} loading loadingRowCount={count} />,
        ({ container }) => {
          expect(container.querySelectorAll("tbody tr")).toHaveLength(count);
          expect(container.querySelector("table")!.getAttribute("aria-busy")).toBe("true");
          for (const r of rs) expect(container.textContent).not.toContain(r.id);
        },
      );
    },
    PROP_TIMEOUT_MS,
  );
});
