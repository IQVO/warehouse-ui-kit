import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { StatusPill } from "./StatusPill";

describe("StatusPill", () => {
  it("maps a known status to its tone and an unknown one to neutral", () => {
    const { container, rerender } = render(<StatusPill status="Cancelled" />);
    expect(container.querySelector("[data-status]")).toHaveAttribute("data-tone", "danger");
    rerender(<StatusPill status="SomethingNew" />);
    expect(container.querySelector("[data-status]")).toHaveAttribute("data-tone", "neutral");
  });

  // Regression (fast-check counterexample "toString"): the lookup used to
  // reach Object.prototype and the pill threw while rendering.
  it.each(["toString", "constructor", "valueOf", "hasOwnProperty", "__proto__"])(
    "renders a status named %s as neutral instead of throwing",
    (status) => {
      const { container } = render(<StatusPill status={status} />);
      expect(container.querySelector("[data-status]")).toHaveAttribute("data-tone", "neutral");
    },
  );
});
