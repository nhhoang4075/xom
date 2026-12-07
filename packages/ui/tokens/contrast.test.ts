import { describe, expect, test } from "bun:test";
import tokens from "./tokens.json";

type Rgba = [number, number, number, number];

function parse(c: string): Rgba {
  if (c.startsWith("#")) {
    const h = c.slice(1);
    return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)).concat(1) as Rgba;
  }
  const m = c.match(/rgba\(([\d.]+),\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\)/);
  if (!m) throw new Error(`Cannot parse color ${c}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}
const over = (fg: Rgba, bg: Rgba): Rgba => {
  const a = fg[3];
  return [0, 1, 2].map((i) => (fg[i] as number) * a + (bg[i] as number) * (1 - a)).concat(1) as Rgba;
};
const lum = (c: Rgba) => {
  const ch = (x: number) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
};
const ratio = (a: Rgba, b: Rgba) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const pairs: [string, string, number][] = [
  ["text", "bg", 4.5],
  ["text", "surface", 4.5],
  ["text-muted", "surface", 4.5],
  ["text-muted", "bg", 4.5],
  ["text-muted", "bg-subtle", 4.5],
  ["text-subtle", "surface", 4.5],
  ["text-subtle", "bg", 4.5],
  ["on-primary", "primary", 4.5],
  ["on-accent", "accent", 4.5],
  ["accent", "surface", 4.5],
  ["accent", "bg", 4.5],
  ["accent-soft-text", "accent-soft", 4.5],
  ["success-text", "success-soft", 4.5],
  ["warning-text", "warning-soft", 4.5],
  ["danger-text", "danger-soft", 4.5],
  ["danger", "surface", 4.5],
  ["role-owner", "role-owner-soft", 4.5],
  ["role-admin", "role-admin-soft", 4.5],
  ["role-member", "role-member-soft", 4.5],
  ["coin-text", "coin-soft", 4.5],
  ["coin-text", "surface", 4.5],
  ["photo-1-text", "photo-1", 4.5],
  ["photo-2-text", "photo-2", 4.5],
  ["photo-3-text", "photo-3", 4.5],
  ["photo-4-text", "photo-4", 4.5],
  ["photo-5-text", "photo-5", 4.5],
  ["photo-6-text", "photo-6", 4.5],
  ["photo-7-text", "photo-7", 4.5],
  ["photo-8-text", "photo-8", 4.5],
  ["text-inverse", "danger", 4.5],
  ["text-inverse", "surface-inverse", 4.5],
  ["text-inverse", "success", 3],
  ["presence-online", "surface", 3],
  ["presence-away", "surface", 3],
  ["presence-busy", "surface", 3],
  ["presence-focusing", "surface", 3],
  ["presence-offline", "surface", 3],
  ["focus-ring", "surface", 3],
  ["focus-ring", "bg", 3],
  ["border-control", "surface", 3],
  ["lock", "surface", 3],
];
const maps: Rgba[] = [
  [20, 30, 40, 1],
  [250, 250, 245, 1],
  [120, 160, 90, 1],
  [200, 170, 120, 1],
];

for (const mode of ["light", "dark"] as const) {
  const c = tokens.color[mode] as Record<string, string>;
  const base = parse(c.surface as string);
  describe(`contrast ${mode}`, () => {
    for (const [f, b, need] of pairs) {
      test(`${f} on ${b} >= ${need}`, () => {
        const raw = c[b] as string;
        const bg = raw === "transparent" ? base : over(parse(raw), base);
        expect(ratio(over(parse(c[f] as string), bg), bg)).toBeGreaterThanOrEqual(need);
      });
    }
    for (const f of ["text", "text-muted"]) {
      test(`${f} on the HUD over every map background >= 4.5`, () => {
        for (const m of maps) {
          expect(ratio(parse(c[f] as string), over(parse(c.hud as string), m))).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });
}
