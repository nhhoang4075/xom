// Dịch toàn bộ tóc LimeZu sang mã nghĩa pixel và dựng khung dáng mới, tự động (tóc không cần vẽ tay từng khung).
// LimeZu có 29 kiểu tóc x 6-7 màu: trong một kiểu, các màu có hình pixel giống hệt nhau, chỉ khác bảng màu. Nên mỗi kiểu
// là MỘT tờ mã (lấy từ biến thể _01) + bảng màu gốc + bảng màu của từng biến thể; id món = Hairstyle_<kiểu>_01.
// Quy tắc dáng mới (chủ dự án đã vẽ tay Hairstyle_01_01, lệch 0 pixel so với quy tắc này): đầu của thân chuẩn cao hơn dáng gốc
// 3 hàng nên cả khung tóc dịch lên 3 hàng, và mọi viền (#3a3a50, #46465e, #565972) là một viền chung 000.
// Mã: 000 viền · 601.. tông tóc (sáng -> tối, đổi theo màu) · 610.. màu cố định của kiểu (cài, nơ...) · 801.. bóng mờ (alpha)
// File khung design/shapes/Hairstyle_*.json đã có thì KHÔNG ghi đè (đó là phần chủ dự án sửa tay trong Item Lab); chỉ báo số khung
// khác phần tự sinh. Muốn sinh lại từ đầu: FORCE_SHAPES=1 bun scripts/build-hairs.ts
// Dùng: bun scripts/build-hairs.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import codes from "../design/codes.js";
import { decodePng } from "./png.ts";

const root = new URL("../", import.meta.url);
const DIR = new URL("assets-private/limezu-full/2_Characters/Character_Generator/Hairstyles/16x16/", root);
const FW = 16,
  FH = 32,
  COLS = 24,
  ROWS = 3,
  W = COLS * FW,
  H = ROWS * FH;
const OUTLINE = "#3a3a50";
const OUTLINE_LIKE = new Set(["#3a3a50", "#46465e", "#565972"]);
// Màu chủ dự án đã chọn khác LimeZu cho mã cố định của một kiểu (áp sau khi kiểm khứ hồi): kiểu -> mã -> màu
const COLOR_OVERRIDES: Record<string, Record<string, string>> = {
  "11": { "610": "#c299e5", "611": "#ffffff" }, // cài tóc: tím và trắng thay cho 2 màu trắng nhạt gốc
};
const DY = -3; // đầu thân chuẩn cao hơn dáng gốc 3 hàng
const lum = (h: string) =>
  0.3 * parseInt(h.slice(1, 3), 16) + 0.59 * parseInt(h.slice(3, 5), 16) + 0.11 * parseInt(h.slice(5, 7), 16);

const byStyle = new Map<string, string[]>();
for (const f of readdirSync(DIR)
  .filter((x) => /^Hairstyle_\d\d_\d\d\.png$/.test(x))
  .sort()) {
  const s = f.slice(10, 12);
  byStyle.set(s, [...(byStyle.get(s) || []), f]);
}

const load = (f: string) => {
  const full = decodePng(readFileSync(new URL(f, DIR))),
    rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) rgba.set(full.rgba.subarray(y * full.w * 4, (y * full.w + W) * 4), y * W * 4);
  return rgba;
};
const hexAt = (d: Uint8ClampedArray, i: number) => {
  const a = d[i * 4 + 3];
  return a
    ? `#${[0, 1, 2].map((k) => d[i * 4 + k].toString(16).padStart(2, "0")).join("")}${a === 255 ? "" : a.toString(16).padStart(2, "0")}`
    : "";
};

mkdirSync(new URL("design/palettes/", root), { recursive: true });
mkdirSync(new URL("design/shapes/", root), { recursive: true });
mkdirSync(new URL("assets-private/codes/", root), { recursive: true });
let fail = 0;
const summary: string[] = [];

for (const [style, files] of byStyle) {
  const id = `Hairstyle_${style}_01`,
    imgs = files.map(load),
    T = imgs[0]!;
  const fail1 = (msg: string) => {
    console.error(`${id}: ${msg}`);
    fail++;
  };

  // 1. phân loại màu của biến thể gốc theo vị trí, kiểm tra các biến thể khớp cùng một tờ mã
  const groups = new Map<string, number[]>();
  for (let i = 0; i < W * H; i++) {
    const h = hexAt(T, i);
    if (h) groups.set(h, [...(groups.get(h) || []), i]);
  }
  for (const [vi, v] of imgs.entries())
    for (let i = 0; i < W * H; i++)
      if (!!v[i * 4 + 3] !== !!T[i * 4 + 3]) {
        fail1(`${files[vi]} khác hình dạng biến thể đầu tại pixel ${i}`);
        break;
      }
  type G = { hex: string; pos: number[]; per: string[] };
  const info: G[] = [...groups].map(([hex, pos]) => ({
    hex,
    pos,
    per: imgs.map((v) => {
      const s = new Set(pos.map((i) => hexAt(v, i)));
      if (s.size !== 1) fail1(`nhóm ${hex} có ${s.size} màu trong một biến thể`);
      return [...s][0]!;
    }),
  }));
  const outline = info.filter((g) => OUTLINE_LIKE.has(g.hex));
  for (const g of outline)
    if (g.per.some((c) => !OUTLINE_LIKE.has(c))) fail1(`viền ${g.hex} đổi màu theo biến thể`);
  const shadow = info.filter((g) => g.hex.length === 9).sort((a, b) => b.pos.length - a.pos.length);
  for (const g of shadow) if (!g.hex.startsWith("#000000")) fail1(`mờ không phải đen: ${g.hex}`);
  const opaque = info.filter((g) => g.hex.length === 7 && !OUTLINE_LIKE.has(g.hex));
  const fixed = opaque.filter((g) => g.per.every((c) => c === g.hex)).sort((a, b) => lum(b.hex) - lum(a.hex));
  const tones = opaque
    .filter((g) => !g.per.every((c) => c === g.hex))
    .sort((a, b) => lum(b.hex) - lum(a.hex));
  if (tones.length < 1 || tones.length > 9)
    fail1(`số tông tóc bất thường: ${tones.length} (${tones.map((g) => g.hex).join(" ")})`); // phần lớn 3 tông, tóc hồng 27-29 có 4-5

  // 2. mã và bảng màu
  const code = new Map<G, number>();
  for (const g of outline) code.set(g, 0);
  for (const [k, g] of shadow.entries()) code.set(g, 801 + k);
  for (const [k, g] of tones.entries()) code.set(g, 601 + k);
  for (const [k, g] of fixed.entries()) code.set(g, 610 + k);
  const colors: Record<string, string> = { "000": OUTLINE };
  const variants: Record<string, Record<string, string>> = {};
  for (const g of [...tones, ...shadow, ...fixed]) colors[String(code.get(g)!)] = g.hex;
  imgs.forEach((_, vi) => {
    const v: Record<string, string> = {};
    for (const g of [...tones, ...shadow]) v[String(code.get(g)!)] = g.per[vi]!;
    variants[files[vi]!.slice(13, 15)] = v;
  });
  const grid = new Int16Array(W * H).fill(codes.EMPTY);
  for (const g of info) for (const i of g.pos) grid[i] = code.get(g)!;
  const pal = {
    id,
    family: 6,
    colors: Object.fromEntries(
      Object.entries(colors).sort(([a], [b]) => (a === "000" ? 1 : b === "000" ? -1 : +a - +b)),
    ),
    alias: { "#46465e": "000", "#565972": "000" },
    variants,
  };

  // 3. khứ hồi: tờ mã + bảng màu của từng biến thể phải dựng lại đúng từng pixel biến thể đó (viền nhạt thành viền chung)
  let diff = 0;
  imgs.forEach((v, vi) => {
    const back = codes.render(
      grid,
      { ...pal, colors: { ...pal.colors, ...variants[files[vi]!.slice(13, 15)] } },
      `${id}/${vi}`,
    );
    for (let i = 0; i < W * H; i++) {
      const s = hexAt(v, i),
        t = back[i * 4 + 3] ? hexAt(back as unknown as Uint8ClampedArray, i) : "";
      if ((OUTLINE_LIKE.has(s) ? OUTLINE : s) !== t) diff++;
    }
  });
  if (diff) fail1(`khứ hồi lệch ${diff} pixel`);

  // 4. khung dáng mới: dịch cả khung lên 3 hàng (hướng Trái, Lên, Xuống; nhún và chạy; hướng Phải tự lật từ Trái)
  const shapes: Record<string, string[]> = {};
  let lost = 0,
    maxY = 0;
  for (const fy of [1, 2])
    for (const d of [1, 2, 3])
      for (let i = 0; i < 6; i++) {
        const fx = d * 6 + i,
          o = new Int16Array(FW * FH).fill(codes.EMPTY);
        for (let y = 0; y < FH; y++)
          for (let x = 0; x < FW; x++) {
            const c = grid[(fy * FH + y) * W + fx * FW + x]!;
            if (c === codes.EMPTY) continue;
            maxY = Math.max(maxY, y);
            const ny = y + DY;
            if (ny < 0) lost++;
            else o[ny * FW + x] = c;
          }
        shapes[`${fx},${fy}`] = codes.codesToShape(o);
      }
  for (const [code, hex] of Object.entries(COLOR_OVERRIDES[style] || {})) {
    if (!(code in pal.colors)) fail1(`COLOR_OVERRIDES: kiểu ${style} không có mã ${code}`);
    pal.colors[code] = hex;
  }
  const out = new URL(`design/shapes/${id}.json`, root);
  const note =
    "Khung dáng mới của tóc, sinh tự động bởi scripts/build-hairs.ts (dịch cả khung lên 3 hàng). Là nguồn gốc: sửa tay trong Item Lab rồi chép đè file này.";
  let status = "ghi";
  if (existsSync(out) && !process.env.FORCE_SHAPES) {
    // đã có file: giữ nguyên, chỉ đối chiếu với phần tự sinh
    const mine = JSON.parse(readFileSync(out, "utf8")).shapes as Record<string, string[]>,
      keys = Object.keys(shapes);
    const same = keys.filter((k) => mine[k]?.join() === shapes[k]!.join()).length;
    status =
      same === keys.length
        ? "giữ file hiện có (giống hệt phần tự sinh)"
        : `giữ file hiện có (${keys.length - same}/${keys.length} khung đã sửa tay khác phần tự sinh)`;
  } else writeFileSync(out, `${JSON.stringify({ note, shapes }, null, 1)}\n`);
  writeFileSync(new URL(`design/palettes/${id}.json`, root), `${JSON.stringify(pal, null, 1)}\n`);
  writeFileSync(
    new URL(`assets-private/codes/${id}.codes.json`, root),
    JSON.stringify({ w: W, h: H, codes: Array.from(grid) }),
  );
  summary.push(
    `${id}: ${files.length} màu, tông ${tones.length}, bóng ${shadow.length}, cố định ${fixed.length}; khứ hồi ${diff} lệch; hàng thấp nhất ${maxY}${lost ? `; MẤT ${lost} pixel trên đỉnh` : ""}; ${status}`,
  );
}
console.log(summary.join("\n"));
if (fail) {
  console.error(`${fail} lỗi`);
  process.exit(1);
}
