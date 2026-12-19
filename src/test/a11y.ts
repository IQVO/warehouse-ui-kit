import axe from "axe-core";
import type { AxeResults, Result } from "axe-core";

/**
 * Accessibility oracle for rendered components (axe-core, the engine behind every mainstream a11y checker).
 *
 * Two rules are off, with the reason, because jsdom cannot answer them and a rule that always passes or
 * always fails is noise:
 *  - `color-contrast`: jsdom has no layout or computed colour. Contrast is pinned where it is decidable, on the
 *    design tokens themselves (`src/tokens/tokens.test.ts`).
 *  - `region`: a component is a fragment, not a page; "all content in landmarks" is a page-level rule.
 * Everything else axe ships for the WCAG 2.x A/AA tags stays on.
 */
const OPTIONS: axe.RunOptions = {
  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
  rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
};

export async function a11yViolations(root: Element): Promise<Result[]> {
  const results: AxeResults = await axe.run(root, OPTIONS);
  return results.violations;
}

/** One line per violation: rule id, impact, the offending markup. Shown in the failure message. */
export function describeViolations(violations: Result[]): string {
  return violations
    .map((v) => `${v.id} (${v.impact ?? "n/a"}): ${v.help}\n${v.nodes.map((n) => `    ${n.html}`).join("\n")}`)
    .join("\n");
}
