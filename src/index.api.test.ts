import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { describe, expect, expectTypeOf, it } from "vitest";
import * as kit from "./index";
import type {
  ChartDatum, ChartTone, Column, DataTableProps, DomainStatus, FetchState, KpiFormat, KpiState, KpiStatProps, KpiTone,
  LinkComponent, LinkProps, NavItem, TimelineStep, TimelineStepState, UseFetchOptions,
} from "./index";

// The public API is the contract six remotes and the console build against. Removing or renaming an export is a
// breaking change for every consumer, so it must be a deliberate edit of `scripts/api-surface.json`, in the same commit,
// and not a side effect of a refactor. `scripts/check-dist.mjs` checks the same list against the built package.
const SURFACE = JSON.parse(readFileSync(join(__dirname, "..", "scripts", "api-surface.json"), "utf8")) as { runtime: string[] };
const RUNTIME_EXPORTS = SURFACE.runtime;

describe("public API: runtime exports", () => {
  it("is exactly the documented list", () => {
    expect(RUNTIME_EXPORTS.length).toBeGreaterThan(20);
    expect(Object.keys(kit).sort()).toEqual([...RUNTIME_EXPORTS].sort());
  });

  it("every component and hook is a function, and the placeholder is a string", () => {
    for (const name of RUNTIME_EXPORTS) {
      const v = (kit as Record<string, unknown>)[name];
      expect(typeof v, name).toBe(name === "NO_VALUE" ? "string" : "function");
    }
  });

  it("FetchError is a real Error subclass that carries the HTTP status", () => {
    const e = new kit.FetchError("down", 503, "/api/x");
    expect(e).toBeInstanceOf(Error);
    expect(e.status).toBe(503);
    expect(e.url).toBe("/api/x");
    expect(e.name).toBe("FetchError");
  });
});

// Compile-time contract: `npm run typecheck` (tsc -b) fails when one of these stops holding, even though nothing
// here runs anything at test time.
describe("public API: types", () => {
  it("keeps the shapes consumers construct", () => {
    expectTypeOf<ChartDatum>().toEqualTypeOf<{ label: string; value: number }>();
    expectTypeOf<ChartTone>().toEqualTypeOf<"neutral" | "accent" | "success" | "warning" | "danger">();
    expectTypeOf<KpiTone>().toEqualTypeOf<"neutral" | "progress" | "success" | "warning" | "danger">();
    expectTypeOf<KpiState>().toEqualTypeOf<"ok" | "no-data" | "unavailable">();
    expectTypeOf<TimelineStepState>().toEqualTypeOf<"done" | "active" | "pending" | "unavailable" | "warning" | "error">();
    expectTypeOf<NavItem>().toExtend<{ id: string; label: string; href: string }>();
    expectTypeOf<NavItem["active"]>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<TimelineStep>().toExtend<{ id: string; context: string; title: string; state: TimelineStepState }>();
    expectTypeOf<KpiStatProps>().toExtend<{ label: string }>();
    expectTypeOf<KpiStatProps["state"]>().toEqualTypeOf<KpiState | undefined>();
    expectTypeOf<KpiStatProps["format"]>().toEqualTypeOf<KpiFormat | undefined>();
    expectTypeOf<DomainStatus>().toBeString();
    expectTypeOf<LinkProps["href"]>().toBeString();
    expectTypeOf<LinkComponent>().toEqualTypeOf<ComponentType<LinkProps>>();
  });

  it("generic components stay generic over the row type", () => {
    type Row = { id: string };
    expectTypeOf<DataTableProps<Row>["rows"]>().toEqualTypeOf<Row[]>();
    expectTypeOf<DataTableProps<Row>["rowKey"]>().toEqualTypeOf<(row: Row) => string>();
    expectTypeOf<Column<Row>["render"]>().toBeFunction();
  });

  it("useFetch returns a discriminable state", () => {
    expectTypeOf(kit.useFetch<{ n: number }>).toBeFunction();
    expectTypeOf<FetchState<{ n: number }>["data"]>().toEqualTypeOf<{ n: number } | null>();
    expectTypeOf<UseFetchOptions["pollMs"]>().toEqualTypeOf<number | undefined>();
  });
});
