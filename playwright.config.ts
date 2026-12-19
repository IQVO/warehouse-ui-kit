import { defineConfig } from "@playwright/test";

// Visual regression of the style-only parts (see docs/development/testing.md). Not part of `npm test`: run it with
// `npm run test:visual` (CI job `visual`) and refresh baselines with `make visual-update` (docker) or the
// `visual-update` workflow. Baselines are Linux/Chromium PNGs: macOS-rendered ones must never be committed.
export default defineConfig({
  testDir: "./visual",
  // {arg} is the snapshot name, so every baseline sits flat in visual/__screenshots__ with no OS suffix: one platform exists.
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  outputDir: "./test-results/visual",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report/visual" }]],
  workers: 1,
  retries: 0,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css",
      // Measured, not guessed: repeated runs in the pinned image (and CI against baselines made elsewhere in that image)
      // differ by 0 pixels at threshold 0, so the tolerance is exactly that: no pixel may change. If a runner ever
      // shows noise, raise `threshold` (per-pixel YIQ distance, 0-1) first, `maxDiffPixels` last, and record the
      // measurement in docs/development/testing.md.
      maxDiffPixels: 0,
      threshold: 0,
    },
  },
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
    launchOptions: { args: ["--font-render-hinting=none", "--disable-lcd-text", "--force-color-profile=srgb"] },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    // The gallery is built first (npm run test:visual). `--bypass-lock`: Playwright kills the server it started, vite then
    // leaves its preview lock file behind, and a second run in the same checkout (visual-update.yml runs one right after
    // the update) finds the dead PID's lock, which may by now be another live process, and refuses to start.
    command: "node node_modules/vite/bin/vite.js preview -c gallery/vite.config.ts --bypass-lock",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
