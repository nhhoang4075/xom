// Dịch trang phục LimeZu sang mã nghĩa pixel (tóc: xem scripts/build-hairs.ts): tờ mã (assets-private/codes), bảng màu của món (design/palettes),
// test khứ hồi và ảnh kiểm vai trò (đỏ áo, xanh lá quần, xanh dương giày) để người duyệt.
// Mỗi món có một bảng cấu hình ở dưới (bước duyệt tay): màu nào là quần, màu nào chỉ là nét viền, màu lạ gán mã nào.
// Dùng: bun scripts/build-items.ts [thư mục ghi ảnh kiểm]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import codes from "../design/codes.js";
import { decodePng } from "./png.ts";

const root = new URL("../", import.meta.url);
const GEN = new URL("assets-private/limezu-full/2_Characters/Character_Generator/", root);
const OUTLINE = "#3a3a50";
const OUTLINE_ALIAS = ["#46465e"]; // viền nhạt: cùng nghĩa với viền (chủ dự án muốn một màu viền)
// mọi màu được coi là viền của một món: viền chung + viền nhạt chung + màu riêng của món (cfg.asOutline)
const outlineLike = (cfg: Outfit) => [...OUTLINE_ALIAS, ...(cfg.asOutline ?? [])];
const FW = 16,
  FH = 32,
  COLS = 24,
  ROWS = 3;

// Cấu hình từng món. Mã = họ·nhóm·bậc (xem artifact "Mã nghĩa pixel"). Bậc 1 là tông chính (sáng), tối dần theo số.
type Outfit = {
  kind: "outfit";
  file: string;
  top: string[];
  pants: string[];
  shoes: string[];
  extra: Record<string, number>;
  asOutline?: string[];
};
const items: Record<string, Outfit> = {
  // Áo len tím, quần xanh rêu, giày cùng màu tím với áo: màu tím vừa là áo vừa là giày, tách theo hàng:
  // từ hàng đầu tiên có pixel quần trở xuống thì màu tím là giày, phía trên là áo.
  Outfit_01_01: {
    kind: "outfit",
    file: "Outfits/16x16/Outfit_01_01.png",
    top: ["#9f74a8", "#805e8e"],
    pants: ["#687253", "#5d6043"],
    shoes: ["#805e8e"],
    extra: {},
    asOutline: ["#787d93"],
  },
};

const lum = (h: string) =>
  0.3 * parseInt(h.slice(1, 3), 16) + 0.59 * parseInt(h.slice(3, 5), 16) + 0.11 * parseInt(h.slice(5, 7), 16);
// bảng màu: mỗi màu khác nhau trong nhóm một mã riêng, sáng → tối; không độn thêm mã trùng màu
function ramp(base: number, colours: string[], out: Record<string, string>) {
  const sorted = [...colours].sort((a, b) => lum(b) - lum(a));
  for (let i = 0; i < sorted.length; i++) out[String(base + i + 1)] = sorted[i];
  return sorted;
}

function paletteOf(cfg: Outfit) {
  const colors: Record<string, string> = { "000": OUTLINE };
  const alias = Object.fromEntries(outlineLike(cfg).map((h) => [h, "000"]));
  ramp(300, cfg.top, colors);
  ramp(400, cfg.pants, colors);
  ramp(500, cfg.shoes, colors);
  for (const [h, code] of Object.entries(cfg.extra)) colors[String(code)] = h;
  return { family: 4, colors, alias };
}

function classify(rgba: Uint8ClampedArray, cfg: Outfit, pal: ReturnType<typeof paletteOf>, label: string) {
  const out = new Int16Array(COLS * FW * ROWS * FH).fill(codes.EMPTY),
    W = COLS * FW;
  const hexAt = (i: number) => {
    const a = rgba[i * 4 + 3];
    return a
      ? `#${[0, 1, 2].map((k) => rgba[i * 4 + k].toString(16).padStart(2, "0")).join("")}${a === 255 ? "" : a.toString(16).padStart(2, "0")}`
      : "";
  };
  const sortedIdx = (cols: string[], base: number) =>
    new Map([...cols].sort((a, b) => lum(b) - lum(a)).map((h, i) => [h, base + i + 1]));
  const unknown = new Map<string, string>();
  for (let fr = 0; fr < COLS * ROWS; fr++) {
    const fx = fr % COLS,
      fy = (fr / COLS) | 0,
      at = (x: number, y: number) => (fy * FH + y) * W + fx * FW + x;
    const top = sortedIdx(cfg.top, 300),
      pants = sortedIdx(cfg.pants, 400),
      shoes = sortedIdx(cfg.shoes, 500);
    let cut = FH; // hàng đầu tiên có pixel quần: từ đó trở xuống màu trùng áo là giày
    for (let y = 0; y < FH && cut === FH; y++)
      for (let x = 0; x < FW; x++)
        if (pants.has(hexAt(at(x, y)))) {
          cut = y;
          break;
        }
    for (let y = 0; y < FH; y++)
      for (let x = 0; x < FW; x++) {
        const h = hexAt(at(x, y));
        if (!h) continue;
        let c: number | undefined;
        if (h === OUTLINE || outlineLike(cfg).includes(h)) c = 0;
        else if (pants.has(h)) c = pants.get(h);
        else if (cfg.extra[h] !== undefined) c = cfg.extra[h];
        else if (y >= cut && shoes.has(h)) c = shoes.get(h);
        else if (top.has(h)) c = top.get(h);
        if (c === undefined) unknown.set(h, `${label} khung ${fx},${fy} (${x},${y})`);
        else out[at(x, y)] = c;
      }
  }
  if (unknown.size)
    throw new Error(
      `${label} màu chưa gán vai trò: ${[...unknown].map(([h, w]) => `${h} @ ${w}`).join("; ")}`,
    );
  void pal;
  return out;
}

// --- PNG ghi ra (ảnh kiểm vai trò)
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function encodePng(w: number, h: number, rgba: Uint8Array) {
  const chunk = (t: string, d: Buffer) => {
    const b = Buffer.alloc(12 + d.length);
    b.writeUInt32BE(d.length, 0);
    b.write(t, 4, "ascii");
    d.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const ROLE = (c: number): [number, number, number] =>
  c === 0
    ? [20, 20, 30]
    : c === codes.EMPTY
      ? [235, 235, 240]
      : c >= 800
        ? [120, 120, 120]
        : c >= 600
          ? [200, 140, 40]
          : c >= 500
            ? [40, 90, 220]
            : c >= 400
              ? [40, 170, 80]
              : [220, 60, 60];

mkdirSync(new URL("design/palettes/", root), { recursive: true });
mkdirSync(new URL("assets-private/codes/", root), { recursive: true });
const reviewDir = process.argv[2];
let fail = 0;
for (const [id, cfg] of Object.entries(items)) {
  const full = decodePng(readFileSync(new URL(cfg.file, GEN)));
  const src = new Uint8ClampedArray(COLS * FW * ROWS * FH * 4),
    W = COLS * FW;
  for (let y = 0; y < ROWS * FH; y++)
    src.set(full.rgba.subarray(y * full.w * 4, (y * full.w + W) * 4), y * W * 4);
  const pal = paletteOf(cfg),
    grid = classify(src, cfg, pal, id),
    back = codes.render(grid, pal, id);
  let diff = 0;
  const tag = (d: ArrayLike<number>, i: number) =>
    d[i * 4 + 3] ? `#${[0, 1, 2, 3].map((k) => d[i * 4 + k].toString(16).padStart(2, "0")).join("")}` : "";
  for (let i = 0; i < W * ROWS * FH; i++) {
    const s = tag(src, i);
    if ((outlineLike(cfg).some((a) => s === `${a}ff`) ? `${OUTLINE}ff` : s) !== tag(back, i)) diff++;
  }
  const count = new Map<number, number>();
  for (const c of grid) if (c !== codes.EMPTY) count.set(c, (count.get(c) || 0) + 1);
  console.log(
    `${id}: khứ hồi ${diff} pixel lệch; mã dùng: ${[...count]
      .sort((a, b) => a[0] - b[0])
      .map(([c, n]) => `${codes.token(c)}×${n}`)
      .join(" ")}`,
  );
  if (diff) fail++;
  writeFileSync(new URL(`design/palettes/${id}.json`, root), `${JSON.stringify({ id, ...pal }, null, 1)}\n`);
  writeFileSync(
    new URL(`assets-private/codes/${id}.codes.json`, root),
    JSON.stringify({ w: W, h: ROWS * FH, codes: Array.from(grid) }),
  );
  if (reviewDir) {
    // hàng nhún và chạy, phóng 6 lần, tô theo vai trò
    const Z = 6,
      w = W * Z,
      h = 2 * FH * Z,
      img = new Uint8Array(w * h * 4);
    for (let y = 0; y < 2 * FH; y++)
      for (let x = 0; x < W; x++) {
        const c = grid[(FH + y) * W + x];
        const [r, g, b] = ROLE(c);
        for (let dy = 0; dy < Z; dy++)
          for (let dx = 0; dx < Z; dx++) {
            const p = ((y * Z + dy) * w + x * Z + dx) * 4;
            img[p] = r;
            img[p + 1] = g;
            img[p + 2] = b;
            img[p + 3] = 255;
          }
      }
    mkdirSync(reviewDir, { recursive: true });
    writeFileSync(`${reviewDir}/${id}-vai-tro.png`, encodePng(w, h, img));
  }
}
if (fail) {
  console.error(`${fail} món khứ hồi lệch`);
  process.exit(1);
}
