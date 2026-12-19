import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fcParams } from "../test/fc";
import { TOKENS_CSS, contrast, declarations, luminance, parseHex } from "../test/tokens";

const ROOT = declarations(TOKENS_CSS, ":root");
const hex = (name: string): [number, number, number] => {
  const v = ROOT.get(name);
  const rgb = v ? parseHex(v) : null;
  if (!rgb) throw new Error(`${name} is not a #hex colour in :root (got ${String(v)})`);
  return rgb;
};

// Text on the surfaces it is drawn on. jsdom has no computed colour, so axe's color-contrast rule is off in
// src/test/a11y.ts and the contrast of the design is pinned here, on the tokens, where it can be decided.
describe("tokens: WCAG 2.x contrast", () => {
  const SURFACES = ["--wh-color-bg", "--wh-color-bg-raised", "--wh-color-bg-sunken"] as const;
  const TEXT = ["--wh-color-text", "--wh-color-text-muted", "--wh-color-text-faint"] as const;

  it.each(SURFACES.flatMap((s) => TEXT.map((t) => [t, s] as const)))("%s on %s is AA for normal text (4.5:1)", (t, s) => {
    expect(contrast(hex(t), hex(s))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["neutral", "progress", "success", "warning", "danger"] as const)(
    "status %s: its colour on its own background is AA (StatusPill and KpiStat draw exactly that pair)",
    (tone) => {
      expect(contrast(hex(`--wh-color-status-${tone}`), hex(`--wh-color-status-${tone}-bg`))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["neutral", "progress", "success", "warning", "danger"] as const)("status %s on the page and card backgrounds is AA", (tone) => {
    for (const s of ["--wh-color-bg", "--wh-color-bg-raised"]) {
      expect(contrast(hex(`--wh-color-status-${tone}`), hex(s)), `${tone} on ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the focus ring (accent) is a 3:1 non-text contrast against both surfaces it sits on", () => {
    for (const s of ["--wh-color-bg", "--wh-color-bg-raised"]) {
      expect(contrast(hex("--wh-color-accent"), hex(s))).toBeGreaterThanOrEqual(3);
    }
  });

  it("the text ramp stays ordered: text > muted > faint, so 'faint' never reads louder than 'muted'", () => {
    const l = (n: string): number => luminance(hex(n));
    expect(l("--wh-color-text")).toBeGreaterThan(l("--wh-color-text-muted"));
    expect(l("--wh-color-text-muted")).toBeGreaterThan(l("--wh-color-text-faint"));
  });
});

describe("contrast(): the oracle is right", () => {
  const rgb = fc.tuple(fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }), fc.integer({ min: 0, max: 255 }));
  it("black on white is 21:1 and a colour on itself is 1:1 (the WCAG definition)", () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
    expect(contrast([12, 34, 56], [12, 34, 56])).toBe(1);
  });
  it("is symmetric and lies in [1, 21]", () => {
    fc.assert(
      fc.property(rgb, rgb, (a, b) => {
        const c = contrast(a, b);
        expect(c).toBeCloseTo(contrast(b, a), 12);
        expect(c).toBeGreaterThanOrEqual(1);
        expect(c).toBeLessThanOrEqual(21 + 1e-9);
      }),
      fcParams(),
    );
  });
  it("parseHex reads #rgb and #rrggbb the same way and refuses everything else", () => {
    expect(parseHex("#0b0f14")).toEqual([11, 15, 20]);
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    for (const bad of ["", "fff", "#ffff", "#gggggg", "rgb(0,0,0)", "var(--x)"]) expect(parseHex(bad)).toBeNull();
  });
});

// A `var(--wh-...)` that names no token silently resolves to the property's initial value: the bug is invisible in
// jsdom and in review. Every reference in the kit's CSS and inline styles must name a declared token.
describe("tokens: every var(--wh-*) in the kit is declared", () => {
  const SRC = join(__dirname, "..");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) return f === "test" ? [] : files(p);
      return /\.(css|tsx?)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });

  const declared = new Set([...ROOT.keys(), ...declarations(TOKENS_CSS, '[data-surface="monitor"]').keys()]);
  // A component may also SET a custom property for its own subtree (`style={{ "--wh-kpi-accent": ... }}` or a CSS
  // declaration); a reference to that one is local, not a design token.
  const assigned = new Set<string>();
  for (const f of files(SRC)) {
    for (const m of readFileSync(f, "utf8").matchAll(/(?:^|[\s{;,"'])(--wh-[\w-]+)["']?(?:\s+as\s+\w+\])?\s*:/g)) assigned.add(m[1] as string);
  }

  it("finds the tokens and the source files (the guard against a vacuous pass)", () => {
    expect(declared.size).toBeGreaterThan(40);
    expect(files(SRC).length).toBeGreaterThan(10);
  });

  it("no reference to an undeclared token", () => {
    const missing: string[] = [];
    for (const f of files(SRC)) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/var\(\s*(--wh-[\w-]+)/g)) {
        const name = m[1] as string;
        if (!declared.has(name) && !assigned.has(name)) missing.push(`${f.slice(SRC.length + 1)}: ${name}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe("tokens: structure", () => {
  it("the spacing scale is strictly increasing", () => {
    const px = [...ROOT].filter(([k]) => /^--wh-space-\d+$/.test(k)).sort(([a], [b]) => Number(a.split("-").pop()) - Number(b.split("-").pop())).map(([, v]) => parseInt(v, 10));
    expect(px.length).toBeGreaterThanOrEqual(8);
    expect(px.every((v, i) => i === 0 || v > (px[i - 1] as number))).toBe(true);
  });

  it("the monitor surface recalibrates sizing only, never colour or status meaning (the file's own promise)", () => {
    const monitor = declarations(TOKENS_CSS, '[data-surface="monitor"]');
    expect(monitor.size).toBeGreaterThan(0);
    for (const k of monitor.keys()) expect(k, `${k} is not a font-size token`).toMatch(/^--wh-font-size-/);
  });

  it("the monitor surface keeps the size ramp ordered", () => {
    const m = declarations(TOKENS_CSS, '[data-surface="monitor"]');
    const order = ["xs", "sm", "md", "lg", "xl", "2xl"].map((k) => parseInt(m.get(`--wh-font-size-${k}`) ?? "NaN", 10));
    expect(order.every((v, i) => i === 0 || v > (order[i - 1] as number))).toBe(true);
  });

  it("no token is declared twice in :root (the later one would silently win)", () => {
    const block = /:root\s*\{([\s\S]*?)\n\}/.exec(TOKENS_CSS.replace(/\/\*[\s\S]*?\*\//g, ""));
    const names = [...(block?.[1] ?? "").matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});
