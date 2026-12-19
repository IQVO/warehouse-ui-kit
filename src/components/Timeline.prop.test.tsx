import { describe, expect } from "vitest";
import { it } from "@fast-check/vitest";
import * as fc from "fast-check";
import { render } from "@testing-library/react";
import { Timeline } from "./Timeline";
import type { TimelineOrientation, TimelineStep, TimelineStepState } from "./Timeline";
import { fcParams, PROP_TIMEOUT_MS } from "../test/fc";

const params = fcParams();

/** The per-state contract from Timeline's docs: what the dot shows, what assistive tech hears, which tone token. */
const SPEC: Record<TimelineStepState, { glyph: string; spoken: string; tone: string }> = {
  done: { glyph: "✓", spoken: "completed", tone: "success" },
  active: { glyph: "•", spoken: "in progress", tone: "progress" },
  pending: { glyph: "", spoken: "not reached yet", tone: "neutral" },
  unavailable: { glyph: "", spoken: "no signal", tone: "warning" },
  warning: { glyph: "!", spoken: "completed with warnings", tone: "warning" },
  error: { glyph: "✕", spoken: "failed", tone: "danger" },
};
const STATES = Object.keys(SPEC) as TimelineStepState[];
const text = fc.string({ unit: fc.constantFrom("a", "b", " ", "-"), minLength: 1, maxLength: 6 });

const steps: fc.Arbitrary<TimelineStep[]> = fc
  .array(
    fc.record(
      {
        context: text,
        title: text,
        state: fc.constantFrom(...STATES),
        timestamp: text,
        detail: text,
        warnings: fc.array(text, { maxLength: 3 }),
        unavailableReason: text,
      },
      { requiredKeys: ["context", "title", "state"] },
    ),
    { maxLength: 6 },
  )
  .map((xs) => xs.map((s, i) => ({ ...s, id: `s${i}` })));

describe("Timeline", () => {
  it.prop([steps, fc.option(fc.constantFrom<TimelineOrientation>("auto", "horizontal", "vertical"), { nil: undefined })], params)(
    "one item per step in order, each state's glyph/spoken label/tone, a connector after every step but the last",
    (ss, orientation) => {
      const { container, unmount } = render(<Timeline steps={ss} orientation={orientation} />);
      const ol = container.querySelector("ol")!;
      expect(ol.className).toBe(
        orientation === "horizontal"
          ? "wh-timeline wh-timeline--horizontal"
          : orientation === "auto"
            ? "wh-timeline wh-timeline--horizontal wh-timeline--auto"
            : "wh-timeline",
      );
      const items = Array.from(ol.children);
      expect(items).toHaveLength(ss.length);
      items.forEach((li, i) => {
        const s = ss[i]!;
        const spec = SPEC[s.state];
        expect(li.getAttribute("data-state")).toBe(s.state);
        expect(li.className).toBe(`wh-timeline__step wh-timeline__step--${s.state}`);
        const dot = li.querySelector<HTMLElement>(".wh-timeline__dot")!;
        expect(dot.textContent).toBe(spec.glyph);
        expect(dot.style.getPropertyValue("--wh-timeline-color")).toBe(`var(--wh-color-status-${spec.tone})`);
        expect(li.querySelector(".wh-timeline__connector") !== null).toBe(i < ss.length - 1);
        expect(li.querySelector(".wh-timeline__context")!.textContent).toBe(s.context);
        expect(li.querySelector(".wh-timeline__title")!.textContent).toBe(s.title);
        expect(li.querySelector(".wh-visually-hidden")!.textContent).toBe(spec.spoken);
        expect(li.querySelector(".wh-timeline__timestamp")?.textContent).toBe(s.timestamp);
        expect(li.querySelector(".wh-timeline__detail")?.textContent).toBe(s.detail);
        const reason = li.querySelector(".wh-timeline__unavailable-reason");
        if (s.state === "unavailable" && s.unavailableReason) expect(reason!.textContent).toBe(`⚠${s.unavailableReason}`);
        else expect(reason).toBeNull();
        expect(Array.from(li.querySelectorAll(".wh-timeline__warning")).map((w) => w.textContent)).toEqual(
          (s.warnings ?? []).map((w) => `⚠${w}`),
        );
      });
      unmount();
    },
    PROP_TIMEOUT_MS,
  );
});
