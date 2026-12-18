import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FreshnessBadge } from "./FreshnessBadge";

describe("FreshnessBadge", () => {
  it("reports a fresh and a stale lag", () => {
    const { rerender } = render(<FreshnessBadge lagSeconds={30} />);
    expect(screen.getByText(/30s behind/)).toBeInTheDocument();
    rerender(<FreshnessBadge lagSeconds={600} />);
    expect(screen.getByText(/10m behind/)).toBeInTheDocument();
  });

  // Regression (fast-check counterexample Infinity): printed "Infinityh behind".
  it.each([null, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "reads %s as unknown, never as a number of seconds",
    (lag) => {
      render(<FreshnessBadge lagSeconds={lag} />);
      expect(screen.getByText(/freshness unknown/)).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
    },
  );
});
