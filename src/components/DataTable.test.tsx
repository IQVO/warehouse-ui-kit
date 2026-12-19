import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { DataTable } from "./DataTable";
import type { Column } from "./DataTable";

interface Row {
  id: string;
  qty: number;
}

const COLUMNS: Column<Row>[] = [
  { key: "id", header: "Order", render: (r) => r.id, width: "40%" },
  { key: "qty", header: "Qty", render: (r) => r.qty, align: "right" },
];
const ROWS: Row[] = [
  { id: "A-1", qty: 3 },
  { id: "A-2", qty: 0 },
];

describe("DataTable", () => {
  it("renders one header per column, aligned left unless the column says otherwise", () => {
    const { container } = render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    const ths = Array.from(container.querySelectorAll<HTMLElement>("thead th"));
    expect(ths.map((th) => th.textContent)).toEqual(["Order", "Qty"]);
    expect(ths.map((th) => th.getAttribute("scope"))).toEqual(["col", "col"]);
    expect(ths.map((th) => th.style.textAlign)).toEqual(["left", "right"]);
    expect(ths[0]!.style.width).toBe("40%");
    const cells = Array.from(container.querySelectorAll<HTMLElement>("tbody tr:first-child td"));
    expect(cells.map((td) => td.textContent)).toEqual(["A-1", "3"]);
    expect(cells.map((td) => td.style.textAlign)).toEqual(["left", "right"]);
  });

  it("is not busy and its rows are not clickable without onRowClick", () => {
    const { container } = render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(container.querySelector("table")).not.toHaveAttribute("aria-busy");
    const tr = container.querySelector<HTMLElement>("tbody tr")!;
    expect(tr.style.cursor).toBe("");
  });

  it("calls onRowClick with the clicked row and shows a pointer", () => {
    const onRowClick = vi.fn();
    const { container } = render(
      <DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} onRowClick={onRowClick} />,
    );
    const trs = container.querySelectorAll<HTMLElement>("tbody tr");
    expect(trs[1]!.style.cursor).toBe("pointer");
    fireEvent.click(trs[1]!);
    expect(onRowClick).toHaveBeenCalledExactlyOnceWith(ROWS[1]);
  });

  it("while loading: aria-busy, five skeleton rows by default (hidden from assistive tech), one cell per column", () => {
    const { container } = render(<DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} loading />);
    expect(container.querySelector("table")).toHaveAttribute("aria-busy", "true");
    const trs = Array.from(container.querySelectorAll("tbody tr"));
    expect(trs).toHaveLength(5);
    for (const tr of trs) {
      expect(tr).toHaveAttribute("aria-hidden", "true");
      expect(tr.querySelectorAll("td")).toHaveLength(COLUMNS.length);
    }
    // skeleton bars vary in width (60-89%) so the placeholder does not read as a solid block
    const widths = trs.map((tr) => (tr.querySelector("td div") as HTMLElement).style.width);
    expect(widths).toEqual(["60%", "73%", "86%", "69%", "82%"]);
    expect(container.textContent).not.toContain("A-1");
  });

  it("the empty state spans every column, with a default message", () => {
    const { container, rerender } = render(<DataTable columns={COLUMNS} rows={[]} rowKey={(r) => r.id} />);
    const td = container.querySelector("tbody td")!;
    expect(td).toHaveAttribute("colspan", "2");
    expect(td.textContent).toBe("No data.");
    rerender(<DataTable columns={COLUMNS} rows={[]} rowKey={(r) => r.id} emptyState="Nothing queued" />);
    expect(container.querySelector("tbody td")!.textContent).toBe("Nothing queued");
  });
});
