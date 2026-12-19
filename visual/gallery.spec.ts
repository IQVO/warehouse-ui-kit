import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// One screenshot per gallery case and surface. The case ids come from the page itself, so a case added to
// gallery/cases*.tsx is covered the moment it exists (its baseline is created by `make visual-update`).
// A missing baseline FAILS (Playwright's default outside --update-snapshots), so a new case cannot slip in unpinned.

async function settled(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Both bundled faces must really be loaded, or the page silently falls back to a system font.
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
  expect(loaded.join()).toContain("Inter");
  expect(loaded.join()).toContain("JetBrains Mono");
}

test.describe("gallery", () => {
  test.beforeEach(async ({ page }) => {
    await settled(page);
  });

  test("every case on both surfaces is pinned", async ({ page }) => {
    await page.waitForSelector("[data-case]");
    const ids = await page.locator("[data-case]").evaluateAll((els) => els.map((e) => e.getAttribute("data-case") ?? ""));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size, "duplicate case ids").toBe(ids.length);
    for (const id of ids) {
      const box = page.locator(`[data-case="${id}"]`);
      // soft: one run reports (and uploads the diff of) every case that moved, not only the first.
      await expect.soft(box).toHaveScreenshot(`${id.replace("/", "-")}.png`);
    }
  });

  test("keyboard focus: skip link and first nav item (standard shell)", async ({ page }) => {
    const box = page.locator('[data-case="standard/appshell"]');
    const header = box.locator(".wh-shell__header");
    await page.waitForSelector("[data-case]");
    await page.locator("body").click({ position: { x: 1, y: 1 } });
    // Tab until the shell's skip link has focus (the cards above it have a button, so the count is not fixed).
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      if (await box.locator(".wh-shell__skip:focus").count()) break;
    }
    await expect(box.locator(".wh-shell__skip:focus-visible")).toHaveCount(1);
    await expect(header).toHaveScreenshot("standard-appshell-focus-skip-link.png");
    await page.keyboard.press("Tab");
    await expect(box.locator(".wh-shell__nav-item:focus-visible")).toHaveCount(1);
    await expect(header).toHaveScreenshot("standard-appshell-focus-nav-item.png");
  });
});
