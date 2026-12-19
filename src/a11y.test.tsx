import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  AppShell, BarChart, Breadcrumbs, Card, DataTable, FreshnessBadge, FunnelChart, KpiStat, LaunchTile,
  LineChart, NavigationProvider, StatusPill, Timeline,
} from "./index";
import type { Column, DomainStatus, LinkComponent, LinkProps, TimelineStep } from "./index";
import { a11yViolations, describeViolations } from "./test/a11y";

// axe walks the whole accessibility tree: a case takes 50-300 ms, so the 5 s default is too tight on a busy runner,
// and a timed-out case leaves axe running into the next one.
vi.setConfig({ testTimeout: 30_000 });

// Every component, in every state a consumer can put it in, has no axe violation (WCAG 2.x A/AA + best practice).
// The component tests pin what each state shows; this file pins that what it shows is reachable and named.

async function expectAccessible(ui: ReactElement): Promise<void> {
  const { container, unmount } = render(ui);
  const violations = await a11yViolations(container);
  unmount();
  expect(violations, describeViolations(violations)).toEqual([]);
}

const STATUSES: DomainStatus[] = [
  "Received", "Allocated", "PartiallyAllocated", "Backordered", "Released", "PartiallyReleased", "Cancelled", "Pending",
  "PENDING", "CLAIMED", "COMPLETED", "Available", "Reserved", "Picked", "Removed", "Unlocated", "Occupied", "Free",
  "Decommissioned", "OnShift", "OnBreak", "OffShift", "ACTIVE", "DEACTIVATED",
];
const DATA = [{ label: "Mon", value: 4 }, { label: "Tue", value: 9 }, { label: "Wed", value: 0 }];
const NAV = [
  { id: "orders", label: "Orders", href: "/orders", active: true },
  { id: "inventory", label: "Inventory", href: "/inventory" },
];

describe("the oracle itself", () => {
  // A check that cannot fail proves nothing: these known-bad fragments (raw HTML, so the linter is not asked to
  // bless them) must each be reported.
  it.each([
    ["a button with no name", "<button type='button'></button>", "button-name"],
    ["an image with no alternative text", "<img src='x.png'>", "image-alt"],
    ["a form control with no label", "<input type='text'>", "label"],
  ])("reports %s", async (_name, html, rule) => {
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.append(host);
    const ids = (await a11yViolations(host)).map((v) => v.id);
    host.remove();
    expect(ids).toContain(rule);
  });
});

describe("accessibility (axe)", () => {
  it.each(STATUSES)("StatusPill %s", async (status) => {
    await expectAccessible(<StatusPill status={status} />);
  });

  it("FreshnessBadge: fresh, stale and unknown", async () => {
    await expectAccessible(
      <>
        <FreshnessBadge lagSeconds={3} />
        <FreshnessBadge lagSeconds={900} />
        <FreshnessBadge lagSeconds={null} />
      </>,
    );
  });

  it("KpiStat in every state, plain and as a link", async () => {
    await expectAccessible(
      <>
        <KpiStat label="Open orders" value={1234} />
        <KpiStat label="Missing" value={null} />
        <KpiStat label="Down" value={null} state="unavailable" />
        <KpiStat label="Late" value={12} threshold={{ warnAbove: 5, dangerAbove: 10 }} delta={{ value: -3, goodDirection: "down" }} />
        <KpiStat label="Linked" value={7} href="/orders?late=1" />
      </>,
    );
  });

  it("Timeline: every step state, in every orientation", async () => {
    const steps: TimelineStep[] = (["done", "active", "pending", "unavailable", "warning", "error"] as const).map((state, i) => ({
      id: `s${i}`,
      context: "order-management",
      title: `Step ${state}`,
      state,
      timestamp: "Sep 4, 11:32 AM",
      ...(state === "unavailable" ? { unavailableReason: "inventory-storage did not respond" } : {}),
    }));
    for (const orientation of ["auto", "horizontal", "vertical"] as const) {
      await expectAccessible(<Timeline steps={steps} orientation={orientation} />);
    }
  });

  it("DataTable: rows (clickable too), loading and empty", async () => {
    type Row = { id: string; name: string; qty: number };
    const columns: Column<Row>[] = [
      { key: "name", header: "Name", render: (r) => r.name },
      { key: "qty", header: "Qty", render: (r) => r.qty, align: "right" },
    ];
    const rows: Row[] = [{ id: "1", name: "Widget", qty: 3 }, { id: "2", name: "Gadget", qty: 0 }];
    await expectAccessible(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />);
    await expectAccessible(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} onRowClick={() => undefined} />);
    await expectAccessible(<DataTable columns={columns} rows={[]} rowKey={(r) => r.id} loading />);
    await expectAccessible(<DataTable columns={columns} rows={[]} rowKey={(r) => r.id} />);
  });

  it.each(["neutral", "accent", "success", "warning", "danger"] as const)("charts in the %s tone", async (tone) => {
    await expectAccessible(<BarChart title="Bars" data={DATA} tone={tone} />);
    await expectAccessible(<LineChart title="Line" data={DATA} tone={tone} />);
    await expectAccessible(<FunnelChart title="Funnel" stages={DATA} tone={tone} />);
  });

  it("charts: vertical bars, a threshold, one point, and every empty state", async () => {
    await expectAccessible(<BarChart title="Bars" data={DATA} orientation="vertical" />);
    await expectAccessible(<LineChart title="Line" data={DATA} threshold={{ value: 5, label: "target" }} />);
    await expectAccessible(<LineChart title="One" data={[{ label: "Mon", value: 4 }]} />);
    await expectAccessible(<BarChart data={[]} />);
    await expectAccessible(<LineChart data={[]} />);
    await expectAccessible(<FunnelChart stages={[]} />);
  });

  it("Card with and without title and actions", async () => {
    await expectAccessible(
      <>
        <Card title="Orders" actions={<button type="button">Export</button>}>body</Card>
        <Card padded={false}>no header</Card>
      </>,
    );
  });

  it("LaunchTile with and without badge", async () => {
    await expectAccessible(
      <>
        <LaunchTile context="order-management" title="Orders" description="All orders" href="/orders" badge="12 late" />
        <LaunchTile context="inventory-storage" title="Inventory" description="Stock" href="/inventory" />
      </>,
    );
  });

  it("AppShell with breadcrumbs and a site switcher, plain and through an injected router link", async () => {
    const shell = (
      <AppShell nav={NAV} siteSwitcher={<select aria-label="Site"><option>S1</option></select>}>
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Orders" }]} />
        <h1>Orders</h1>
      </AppShell>
    );
    await expectAccessible(shell);
    const RouterLink: LinkComponent = ({ href, children, ...rest }: LinkProps) => <a data-router="1" href={href} {...rest}>{children}</a>;
    await expectAccessible(<NavigationProvider link={RouterLink}>{shell}</NavigationProvider>);
  });
});
