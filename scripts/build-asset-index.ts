// Lập chỉ mục asset LimeZu bản trả phí (16x16) cho design/asset-browser.html.
// Cách chạy: bun scripts/build-asset-index.ts  ->  ghi assets-private/limezu-full/index.json (thư mục này không vào repo).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dir, "..", "assets-private", "limezu-full");
const interiors = join(root, "1_Interiors", "16x16");
const animated = join(root, "3_Animated_objects", "16x16", "spritesheets");

/** Kích thước PNG (px) đọc từ khối IHDR, không cần giải mã ảnh. */
function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

const pngs = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort(byNumber);

/** So sánh tên theo số cuối: `X_2.png` trước `X_10.png`. */
function byNumber(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

const entry = (dir: string, name: string) => ({
  f: relative(root, join(dir, name)),
  ...pngSize(join(dir, name)),
});

const singlesDir = join(interiors, "Theme_Sorter_Singles");
const themes = readdirSync(singlesDir)
  .filter((d) => /^\d+_/.test(d))
  .sort(byNumber)
  .map((d) => ({
    key: d,
    name: d
      .replace(/^\d+_/, "")
      .replace(/_?Singles$/i, "")
      .replace(/_/g, " ")
      .trim(),
    items: pngs(join(singlesDir, d)).map((n) => entry(join(singlesDir, d), n)),
  }));

const builderDir = join(interiors, "Room_Builder_subfiles");
const builder = pngs(builderDir).map((n) => entry(builderDir, n));
const sheets = [entry(interiors, "Room_Builder_16x16.png"), entry(interiors, "Interiors_16x16.png")];
const animations = pngs(animated).map((n) => entry(animated, n));

writeFileSync(join(root, "index.json"), JSON.stringify({ themes, builder, sheets, animations }));
console.log(
  `${themes.length} chủ đề, ${themes.reduce((n, t) => n + t.items.length, 0)} món, ${builder.length} bộ sàn/tường, ${animations.length} vật động`,
);
