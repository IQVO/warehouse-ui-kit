import type { ReactElement } from "react";
import { BarChart, Card, DataTable, FunnelChart, LineChart, Timeline } from "../src/index";
import type { ChartTone, Column, TimelineStep } from "../src/index";
import type { GalleryCase } from "./cases";

// Timeline, DataTable and the three SVG charts. Fixed data, fixed timestamps (strings, never a clock).

const TONES: ChartTone[] = ["neutral", "accent", "success", "warning", "danger"];
const WEEK = [
  { label: "Mon", value: 42 }, { label: "Tue", value: 58 }, { label: "Wed", value: 0 }, { label: "Thu", value: 71 },
  { label: "Fri", value: 66 },
];
const FUNNEL = [
  { label: "Received", value: 1000 }, { label: "Allocated", value: 870 }, { label: "Released", value: 640 },
];

const STEPS: TimelineStep[] = [
  { id: "1", context: "order-management", title: "Received", state: "done", timestamp: "Sep 4, 11:32" },
  { id: "2", context: "inventory-storage", title: "Allocated", state: "warning", warnings: ["Line 2 backordered"] },
  { id: "3", context: "fulfillment", title: "Picking", state: "active", detail: "Task T-88" },
  { id: "4", context: "fulfillment", title: "Packing", state: "unavailable", unavailableReason: "no answer from fulfillment" },
  { id: "5", context: "shipping", title: "Dispatch", state: "error" },
  { id: "6", context: "shipping", title: "Delivered", state: "pending" },
];

interface Row { id: string; name: string; qty: number }
const COLUMNS: Column<Row>[] = [
  { key: "id", header: "SKU", render: (r) => <span className="wh-numeric">{r.id}</span> },
  { key: "name", header: "Name", render: (r) => r.name },
  { key: "qty", header: "Qty", render: (r) => <span className="wh-numeric">{r.qty}</span>, align: "right", width: "80px" },
];
const ROWS: Row[] = [
  { id: "SKU-001", name: "Widget", qty: 3 },
  { id: "SKU-002", name: "Gadget", qty: 1200 },
];
const sized = (width: number, el: ReactElement) => <div style={{ width }}>{el}</div>;

export const DATA_CASES: GalleryCase[] = [
  { id: "timeline-vertical", width: 360, render: () => <Timeline steps={STEPS} /> },
  { id: "timeline-horizontal", width: 1000, render: () => <Timeline steps={STEPS} orientation="horizontal" /> },
  {
    id: "datatable",
    width: 440,
    render: () => (
      <div style={{ display: "grid", gap: 8 }}>
        <Card padded={false} title="Stock">
          <DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} onRowClick={() => undefined} />
        </Card>
        <DataTable columns={COLUMNS} rows={[]} rowKey={(r) => r.id} loading loadingRowCount={2} />
        <DataTable columns={COLUMNS} rows={[]} rowKey={(r) => r.id} emptyState={<em>No stock.</em>} />
      </div>
    ),
  },
  {
    id: "charts",
    width: 760,
    render: () => (
      <div className="gallery__row" style={{ alignItems: "flex-start" }}>
        {sized(300, <BarChart title="Bars" data={WEEK} height={90} />)}
        {sized(300, <BarChart title="Vertical" data={WEEK} orientation="vertical" tone="accent" height={90} />)}
        {sized(300, <LineChart title="Line" data={WEEK} threshold={{ value: 50, label: "target" }} height={90} />)}
        {sized(420, <FunnelChart title="Funnel" stages={FUNNEL} />)}
        {sized(300, <BarChart data={[]} />)}
        {sized(300, <LineChart data={[]} />)}
      </div>
    ),
  },
  {
    id: "chart-tones",
    width: 640,
    render: () => (
      <div className="gallery__row" style={{ alignItems: "flex-start" }}>
        {TONES.map((t) => <div key={t} style={{ width: 100 }}><BarChart data={WEEK.slice(0, 3)} tone={t} height={50} /></div>)}
        {TONES.map((t) => <div key={`l${t}`} style={{ width: 100 }}><LineChart data={WEEK} tone={t} height={50} /></div>)}
      </div>
    ),
  },
];
