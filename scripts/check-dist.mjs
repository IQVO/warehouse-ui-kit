#!/usr/bin/env node
// check-dist.mjs: the BUILT package is what the console and the remotes consume (`main`, `types`, `exports`, the
// `./tokens.css` subpath), so check that, not the sources. Run after `npm run build` (CI job `build`, `make check`).
//   1. every file the package.json entry points name exists;
//   2. the ES bundle exports exactly scripts/api-surface.json's runtime list;
//   3. the type declarations name every one of them;
//   4. the stylesheet carries the design tokens;
//   5. react and react-dom stay peers: the bundle imports them and does not inline them.
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const surface = JSON.parse(readFileSync(join(root, "scripts", "api-surface.json"), "utf8"));
const problems = [];
const fail = (m) => problems.push(m);

const entry = (p) => join(root, p);
const pointers = new Set([pkg.main, pkg.types, pkg.exports?.["."]?.import, pkg.exports?.["."]?.types, pkg.exports?.["./tokens.css"], ...surface.files]);
for (const p of pointers) {
  if (!p) fail("package.json is missing an entry point (main, types or exports)");
  else if (!existsSync(entry(p))) fail(`${p} does not exist: run \`npm run build\` first, or the entry point is wrong`);
}
if (problems.length) done();

const bundleFile = entry(pkg.exports["."].import);
const bundle = readFileSync(bundleFile, "utf8");
const mod = await import(pathToFileURL(bundleFile).href);
const got = Object.keys(mod).sort();
const want = [...surface.runtime].sort();
for (const n of want) if (!got.includes(n)) fail(`the bundle no longer exports ${n} (a breaking change for every consumer)`);
for (const n of got) if (!want.includes(n)) fail(`the bundle exports ${n}, which is not in scripts/api-surface.json: add it there in the same commit`);

// The declaration entry may only re-export (`export * from '../index.js'`): follow relative re-exports to the real file.
function declarations(file, seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return "";
  seen.add(file);
  const text = readFileSync(file, "utf8");
  let all = text;
  for (const m of text.matchAll(/from\s*['"](\.[^'"]+)['"]/g)) {
    const target = join(dirname(file), m[1].replace(/\.js$/, ""));
    for (const cand of [`${target}.d.ts`, join(target, "index.d.ts")]) all += declarations(cand, seen);
  }
  return all;
}
const dts = declarations(entry(pkg.types));
for (const n of want) if (!new RegExp(`\\b${n}\\b`).test(dts)) fail(`the type declarations (from ${pkg.types}) do not mention ${n}`);

const css = readFileSync(entry(pkg.exports["./tokens.css"]), "utf8");
for (const t of ["--wh-color-bg:", "--wh-color-text:", "--wh-space-1:", "--wh-focus-ring:", ".wh-shell", ".wh-kpi"]) {
  if (!css.includes(t)) fail(`${pkg.exports["./tokens.css"]} does not contain ${t}`);
}

for (const peer of ["react", "react-dom"]) {
  if (!(peer in (pkg.peerDependencies ?? {}))) fail(`${peer} is not a peer dependency`);
}
if (!/from\s*["']react\/jsx-runtime["']|from\s*["']react["']/.test(bundle)) fail("the bundle does not import react: it may have inlined it");
if (/__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|ReactCurrentDispatcher/.test(bundle)) fail("the bundle contains React internals: react was inlined, consumers would get a second copy");

done();

function done() {
  if (problems.length) {
    console.error(`check-dist: ${problems.length} problem(s)\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`check-dist: ok (${want.length} exports, ${pointers.size} entry points, tokens and peers intact)`);
}
