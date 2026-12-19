import { AppShell, Breadcrumbs, Card, FreshnessBadge, KpiStat, LaunchTile, StatusPill } from "../src/index";
import type { DomainStatus } from "../src/index";
import type { GalleryCase } from "./cases";

// Style-only parts: Card (inline styles), the shell chrome, the badges and KpiStat. Every text is a fixed literal and
// no case reads a clock, so a render is a pure function of the kit's source. Cases are deliberately small: a baseline is
// text-heavy PNG, and the whole set has to stay small enough to live in git (budget in docs/development/testing.md).

// One status per tone lane plus the unknown-status fallback. The full status table is pinned by StatusPill.test.tsx.
const STATUSES: DomainStatus[] = ["Released", "Received", "Pending", "Backordered", "Cancelled", "OnBreak", "Free", "SomethingNew"];

const NAV = [
  { id: "orders", label: "Orders", href: "#orders", active: true },
  { id: "inventory", label: "Inventory", href: "#inventory" },
  { id: "tasks", label: "Tasks", href: "#tasks" },
];

export const CHROME_CASES: GalleryCase[] = [
  {
    id: "card",
    width: 440,
    render: () => (
      <div style={{ display: "grid", gap: 8 }}>
        <Card title="Orders" actions={<button type="button">Export</button>}>Title and action.</Card>
        <Card title={<strong>Node title</strong>}>Node title.</Card>
        <Card padded={false}>No header, no padding.</Card>
      </div>
    ),
  },
  {
    id: "appshell",
    width: 720,
    render: () => (
      <AppShell nav={NAV} siteSwitcher={<select aria-label="Site"><option>Site S1</option></select>}>
        <Breadcrumbs items={[{ label: "Home", href: "#home" }, { label: "Orders", href: "#orders" }, { label: "ORD-1042" }]} />
      </AppShell>
    ),
  },
  {
    id: "launch-tile",
    width: 320,
    render: () => <LaunchTile context="order-management" title="Orders" description="Every order, receipt to release" href="#orders" badge="12 late" />,
  },
  {
    id: "badges",
    width: 560,
    render: () => (
      <div className="gallery__row">
        {STATUSES.map((s) => <StatusPill key={s} status={s} />)}
        {STATUSES.slice(0, 3).map((s) => <StatusPill key={`sm${s}`} status={s} size="sm" />)}
        <FreshnessBadge lagSeconds={3} />
        <FreshnessBadge lagSeconds={600} />
        <FreshnessBadge lagSeconds={null} />
      </div>
    ),
  },
  {
    id: "kpi",
    width: 720,
    render: () => (
      <div className="gallery__grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        <KpiStat label="Open orders" value={13480} caption="orders pending" delta={{ value: 12, goodDirection: "up" }} />
        <KpiStat label="Pick queue" value={null} state="unavailable" caption="service did not respond" />
        <KpiStat label="Late" value={12} threshold={{ warnAbove: 5, dangerAbove: 10 }} delta={{ value: 4, goodDirection: "down" }} />
        <KpiStat label="Accuracy" value={0.987} format="percent" tone="success" href="#accuracy" />
        <KpiStat label="Backlog" value={7} threshold={{ warnAbove: 5, dangerAbove: 10 }} />
        <KpiStat label="No reading" value={null} />
      </div>
    ),
  },
];
