import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { FreshnessBadge } from "./FreshnessBadge";
import { StatusPill } from "./StatusPill";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

const fg = (tone: string): string => `var(--wh-color-status-${tone})`;
const bg = (tone: string): string => `var(--wh-color-status-${tone}-bg)`;

/** Reference for the lag text, from the component's own examples: whole seconds, then whole minutes, then hours. */
function lagText(s: number): string {
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(1)}h`;
}

describe("FreshnessBadge: text and tone", () => {
  const lag = fc.oneof(
    fc.constantFrom(0, 59, 59.4, 59.6, 60, 3599, 3600, 119, 120, 121),
    fc.double({ min: 0, max: 400_000, noNaN: true }),
  );

  it.prop([lag, fc.option(fc.integer({ min: 0, max: 7200 }), { nil: undefined })], params)(
    "says '<lag> behind' in units of s/m/h, warning strictly above the threshold (default 120 s), success otherwise",
    (lagSeconds, threshold) => {
      const { container, unmount } = render(
        <FreshnessBadge lagSeconds={lagSeconds} staleThresholdSeconds={threshold} />,
      );
      const badge = container.firstElementChild as HTMLElement;
      const tone = lagSeconds > (threshold ?? 120) ? "warning" : "success";
      expect(badge.textContent).toBe(`${lagText(lagSeconds)} behind`);
      expect(badge.style.color).toBe(fg(tone));
      expect(badge.style.background).toBe(bg(tone));
      expect((badge.firstElementChild as HTMLElement).style.background).toBe(fg(tone));
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.integer({ min: 0, max: 7200 })], params)(
    "a lag exactly at the threshold is still fresh (stale means strictly above)",
    (lagSeconds) => {
      const { container, unmount } = render(
        <FreshnessBadge lagSeconds={lagSeconds} staleThresholdSeconds={lagSeconds} />,
      );
      expect((container.firstElementChild as HTMLElement).style.color).toBe(fg("success"));
      unmount();
    },
    PROP_TIMEOUT_MS,
  );

  it.prop([fc.constantFrom(null, Number.NaN, Infinity, -Infinity)], params)(
    "no reading is the neutral 'freshness unknown'",
    (lagSeconds) => {
      const { container, unmount } = render(<FreshnessBadge lagSeconds={lagSeconds} />);
      const badge = container.firstElementChild as HTMLElement;
      expect(badge.textContent).toBe(" freshness unknown");
      expect(badge.style.color).toBe(fg("neutral"));
      expect(badge.style.background).toBe(bg("neutral"));
      expect((badge.firstElementChild as HTMLElement).style.background).toBe(fg("neutral"));
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});

describe("StatusPill: tone tokens and size", () => {
  const tones = ["neutral", "progress", "success", "warning", "danger"] as const;
  const KNOWN: Record<string, (typeof tones)[number]> = {
    Cancelled: "danger",
    Released: "success",
    CLAIMED: "progress",
    Backordered: "warning",
    PENDING: "neutral",
  };

  it.prop(
    [
      fc.oneof(fc.constantFrom(...Object.keys(KNOWN)), fc.string({ maxLength: 6 })),
      fc.option(fc.constantFrom(...tones), { nil: undefined }),
      fc.option(fc.constantFrom<"sm" | "md">("sm", "md"), { nil: undefined }),
    ],
    params,
  )(
    "colors come from the resolved tone's tokens; sm is smaller than the default md",
    (status, tone, size) => {
      const { container, unmount } = render(<StatusPill status={status} tone={tone} size={size} />);
      const pill = container.querySelector<HTMLElement>("[data-status]")!;
      const resolved = tone ?? (Object.hasOwn(KNOWN, status) ? KNOWN[status]! : "neutral");
      expect(pill.dataset.tone).toBe(resolved);
      expect(pill.style.color).toBe(fg(resolved));
      expect(pill.style.background).toBe(bg(resolved));
      expect((pill.firstElementChild as HTMLElement).style.background).toBe(fg(resolved));
      const sm = size === "sm";
      expect(pill.style.fontSize).toBe(sm ? "var(--wh-font-size-xs)" : "var(--wh-font-size-sm)");
      expect(pill.style.padding).toBe(sm ? "3px 8px" : "5px 10px");
      expect(pill.textContent).toBe(status);
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});
