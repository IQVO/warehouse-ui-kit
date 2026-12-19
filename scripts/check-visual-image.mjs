#!/usr/bin/env node
// check-visual-image.mjs: the visual baselines are only valid in the browser build that made them, so the Playwright
// image tag (ci.yml job `visual`, visual-update.yml, the Makefile) must equal the exact @playwright/test version in
// package.json. Playwright itself would fail with "Executable doesn't exist" on a mismatch, but late and cryptically;
// this fails first, in one line, and says which file drifted. Run by CI job `visual` (npm run check:visual-image).
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const version = JSON.parse(read("package.json")).devDependencies["@playwright/test"];
const problems = [];

if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  problems.push(`package.json: @playwright/test must be an exact version (got ${JSON.stringify(version)}); a range would let the browser drift away from the image`);
}
for (const file of [".github/workflows/ci.yml", ".github/workflows/visual-update.yml", "Makefile"]) {
  const tags = [...read(file).matchAll(/mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-noble/g)].map((m) => m[1]);
  if (tags.length === 0) problems.push(`${file}: no mcr.microsoft.com/playwright:v<version>-noble image found`);
  for (const t of tags) if (t !== version) problems.push(`${file}: image tag v${t} != @playwright/test ${version}`);
}

if (problems.length > 0) {
  console.error(problems.map((p) => `check-visual-image: ${p}`).join("\n"));
  console.error("FIX: bump all four together, then regenerate the baselines (make visual-update or the visual-update workflow).");
  process.exit(1);
}
console.log(`check-visual-image: ok (Playwright ${version} == image tag in ci.yml, visual-update.yml, Makefile)`);
