// Sinh mã nghĩa pixel cho thân (Body_01..03): bảng màu và tờ mã (assets-private/codes),
// rồi chạy test khứ hồi: PNG gốc → mã → tô lại bằng bảng màu phải ra đúng từng pixel (viền nhạt #46465e được gộp vào viền #3a3a50).
// Dùng: bun scripts/build-codes.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import codes from "../design/codes.js";
import { decodePng } from "./png.ts";

type Pal = { id: string; family: number; colors: Record<string, string>; alias: Record<string, string> };
const root = new URL("../", import.meta.url);
const GEN = new URL("assets-private/limezu-full/2_Characters/Character_Generator/", root);

const OUTLINE = "#3a3a50";
const alias = { "#46465e": "000" };
// Mã theo vai trò: 101 da, 102 da tối, 103 da sáng, 104 má/đậm, 105 mũi tai, 106 điểm tím; 201 mắt (họ 2)
const tones: Record<string, string[]> = {
  Body_01: ["#bf8b78", "#b57972", "#c49d85", "#aa5e56", "#b2736d", "#6c5981"],
  Body_02: ["#ffcbb0", "#f6ae9f", "#ffdbba", "#f69784", "#d3a38d", "#6c5981"],
  Body_03: ["#ffb893", "#f69784", "#ffcca8", "#e07070", "#d3a38d", "#6c5981"],
};
const palettes = Object.fromEntries(
  Object.entries(tones).map(([id, t]) => [
    id,
    {
      id,
      family: 1,
      colors: {
        "000": OUTLINE,
        ...Object.fromEntries(t.map((h, i) => [String(101 + i), h])),
        "201": "#674d49",
      },
      alias,
    } satisfies Pal,
  ]),
);

mkdirSync(new URL("design/palettes/", root), { recursive: true });
mkdirSync(new URL("design/shapes/", root), { recursive: true });
mkdirSync(new URL("assets-private/codes/", root), { recursive: true });

let fail = 0;
for (const [id, pal] of Object.entries(palettes)) {
  writeFileSync(new URL(`design/palettes/${id}.json`, root), `${JSON.stringify(pal, null, 1)}\n`);
  for (const [name, file, extra] of [
    [id, `Bodies/16x16/${id}.png`, {}],
    ["Eyes_01", "Eyes/16x16/Eyes_01.png", {}],
  ] as const) {
    // v1 chỉ dùng hàng 0–2 (đứng, nhún, chạy) của sheet 384 px: 24 cột × 3 hàng khung 16×32
    const full = decodePng(readFileSync(new URL(file, GEN)));
    const img = { w: 384, h: 96, rgba: new Uint8ClampedArray(384 * 96 * 4) };
    for (let y = 0; y < 96; y++)
      img.rgba.set(full.rgba.subarray(y * full.w * 4, (y * full.w + 384) * 4), y * 384 * 4);
    const ep: Pal =
      name === "Eyes_01" ? { ...pal, colors: { ...pal.colors, "201": "#674d49", "106": "#6c5981" } } : pal;
    const grid = codes.encode(img.rgba, img.w, img.h, ep, `${id}/${name}`);
    const back = codes.render(grid, ep, `${id}/${name}`);
    // khứ hồi so với ảnh gốc đã gộp viền nhạt vào viền
    let diff = 0;
    for (let i = 0; i < img.w * img.h; i++) {
      const tag = (d: ArrayLike<number>) =>
        d[i * 4 + 3]
          ? `#${[0, 1, 2, 3].map((k) => d[i * 4 + k].toString(16).padStart(2, "0")).join("")}`
          : "";
      const hex = tag(img.rgba),
        want = hex === "#46465eff" ? `${OUTLINE}ff` : hex,
        got = tag(back);
      if (want !== got) diff++;
    }
    console.log(
      `khứ hồi ${name}${name === id ? "" : ` (bảng ${id})`}: ${img.w}x${img.h}, ${diff} pixel lệch`,
    );
    if (diff) fail++;
    if (name === id || id === "Body_02")
      writeFileSync(
        new URL(`assets-private/codes/${name}.codes.json`, root),
        JSON.stringify({ w: img.w, h: img.h, codes: Array.from(grid) }),
      );
  }
}

// Khung thân trần vẽ tay (design/shapes/body-hand.json) là nguồn gốc, vẽ và xuất từ Sprite Lab, không sinh ở đây.
if (fail) {
  console.error(`${fail} khứ hồi lệch`);
  process.exit(1);
}
