import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Reads `src/tokens/tokens.css`. Test support only: the library build never imports it. */
export const TOKENS_CSS = readFileSync(join(__dirname, "..", "tokens", "tokens.css"), "utf8");

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** The custom properties declared in the flat (non-nested) rules whose selector is `selector`, name -> raw value. */
export function declarations(css: string, selector: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rule of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((rule[1] ?? "").trim() !== selector) continue;
    for (const d of (rule[2] ?? "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(d[1] as string, (d[2] as string).trim());
  }
  return out;
}

/** `#rgb`, `#rrggbb` -> [r, g, b] in 0..255, or null for anything else. */
export function parseHex(v: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
  if (!m) return null;
  let h = m[1] as string;
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2.x relative luminance. */
export function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2.x contrast ratio, 1..21, symmetric in its arguments. */
export function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
