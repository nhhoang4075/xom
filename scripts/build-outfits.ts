// Dựng áo cùng dáng với Outfit_01_01 (chủ dự án đã vẽ tay 36 khung dáng mới) cho các kiểu khác.
// Cùng dáng nghĩa là tờ pixel gốc có cùng hình dạng (SAME), nên mã nghĩa của Outfit_01_01 áp được cho từng pixel gốc:
// màu của kiểu khác tại các vị trí mã 301/302/401/402/501 của Outfit_01_01 cho ra màu của mã đó (lấy màu chiếm đa số).
// Khung dáng mới = khung đã vẽ của Outfit_01_01, chỉ đổi bảng màu. Chi tiết riêng của kiểu (cổ, túi, sọc...) KHÔNG tự sinh:
// script chỉ in ra pixel gốc lệch khỏi màu đa số để chủ dự án sửa tay trong Item Lab.
// File design/shapes/Outfit_*.json đã có thì không ghi đè (FORCE_SHAPES=1 để ghi lại).
// Dùng: bun scripts/build-outfits.ts 11 14 16 ...   (số kiểu, mặc định: nhóm cùng dáng)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { decodePng } from "./png.ts";

const root = new URL("../", import.meta.url);
const DIR = new URL("assets-private/limezu-full/2_Characters/Character_Generator/Outfits/16x16/", root);
const OUTLINE = "#3a3a50",
  OUTLINE_LIKE = new Set(["#3a3a50", "#46465e", "#565972"]);
const SAME = ["11", "14", "16", "19", "20", "21"];
const styles = process.argv.slice(2).length ? process.argv.slice(2) : SAME;
const ref = JSON.parse(
  readFileSync(new URL("assets-private/codes/Outfit_01_01.codes.json", root), "utf8"),
) as { w: number; h: number; codes: number[] };
const refShape = JSON.parse(readFileSync(new URL("design/shapes/Outfit_01_01.json", root), "utf8")) as {
  shapes: Record<string, string[]>;
};
const hex = (d: Uint8ClampedArray, p: number) =>
  d[p + 3] ? `#${[0, 1, 2].map((k) => d[p + k].toString(16).padStart(2, "0")).join("")}` : "";
const CODES = [301, 302, 401, 402, 501];
const lum = (h: string) =>
  0.3 * parseInt(h.slice(1, 3), 16) + 0.59 * parseInt(h.slice(3, 5), 16) + 0.11 * parseInt(h.slice(5, 7), 16);

function mapOf(file: string) {
  const im = decodePng(readFileSync(new URL(file, DIR))),
    by = new Map<number, Map<string, number>>(),
    stray: string[] = [];
  for (let i = 0; i < ref.w * ref.h; i++) {
    const c = ref.codes[i]!;
    if (c < 0) continue;
    const h = hex(im.rgba, (((i / ref.w) | 0) * im.w + (i % ref.w)) * 4);
    if (!h || c === 0) continue;
    const m = by.get(c) ?? new Map();
    m.set(h, (m.get(h) ?? 0) + 1);
    by.set(c, m);
  }
  const colors: Record<string, string> = {};
  for (const c of CODES) {
    const m = by.get(c);
    if (!m) continue;
    const top = [...m].sort((a, b) => b[1] - a[1]);
    colors[String(c)] = top[0]![0];
    for (const [h, n] of top.slice(1)) if (!OUTLINE_LIKE.has(h)) stray.push(`${c}:${h}×${n}`);
  }
  return { colors, stray };
}

// --- Chi tiết riêng của kiểu (DETAILS=19,14...): chép từ pixel gốc sang khung dáng mới.
// Áo mới = áo gốc có đầu lên 3 hàng và thêm đúng MỘT hàng thân (xem khung Outfit_01_01 đã vẽ). Với từng khung: vùng thân là các hàng từ hàng
// đầu có pixel tới trước hàng đầu tiên có mã quần/giày; vùng thân mới dài hơn vùng thân gốc 1 hàng; chọn hàng gốc bị nhân đôi sao cho khớp
// nhất với khung mới, rồi pixel áo (301/302) của khung mới lấy màu của pixel gốc ở cùng cột, hàng tương ứng. Khung không khớp thì giữ
// nguyên (chỉ đổi màu) và được báo cáo.
const parseRow = (r: string) => r.split(" ").map((t) => (t === "..." ? -1 : t === "***" ? -2 : +t));
const tok = (c: number) => (c === -1 ? "..." : c === -2 ? "***" : String(c).padStart(3, "0"));
const zoneOf = (rows: number[][]) => {
  const nz = rows.map((r) => r.some((c) => c >= 0));
  const a = nz.indexOf(true);
  let b = rows.findIndex((r) => r.some((c) => c >= 400 && c < 600));
  if (b < 0) b = rows.length;
  return a < 0 ? [] : Array.from({ length: b - a }, (_, i) => a + i);
};
// Khung mà phép chép chi tiết không khớp: dùng khung Outfit_19_01 chủ dự án đã sửa tay (hình thân đúng), mã chi tiết 303+ đổi về 301/302 để chủ dự án vẽ lại chi tiết của kiểu.
const fix19 = JSON.parse(readFileSync(new URL("design/shapes/Outfit_19_01.json", root), "utf8"))
  .shapes as Record<string, string[]>;
function transfer(
  s: string,
  files: string[],
  pal: { colors: Record<string, string>; variants: Record<string, Record<string, string>> },
) {
  const im = decodePng(readFileSync(new URL(`Outfit_${s}_01.png`, DIR))),
    W = ref.w;
  const hexAbs = (x: number, y: number) => hex(im.rgba, (y * im.w + x) * 4);
  const used = (i: number) => {
    const fy = ((i / W) | 0) >> 5,
      fx = (i % W) >> 4;
    return fy >= 1 && fx >= 6;
  }; // chỉ các khung đang dùng: hàng nhún/chạy, hướng trái, lên, xuống (hàng đứng và hướng phải bỏ qua)
  const cnt = new Map<number, Map<string, number>>();
  for (let i = 0; i < W * ref.h; i++) {
    const c = ref.codes[i]!;
    if ((c !== 301 && c !== 302) || !used(i)) continue;
    const h = hexAbs(i % W, (i / W) | 0);
    if (!h) continue;
    const m = cnt.get(c) ?? new Map();
    m.set(h, (m.get(h) ?? 0) + 1);
    cnt.set(c, m);
  }
  const table = new Map<string, number>(); // màu -> mã (họ áo)
  for (const c of [301, 302]) table.set([...cnt.get(c)!].sort((a, b) => b[1] - a[1])[0]![0], c);
  const extra = new Map<string, number>();
  for (const m of cnt.values())
    for (const [h, n] of m) if (!OUTLINE_LIKE.has(h) && !table.has(h)) extra.set(h, (extra.get(h) ?? 0) + n);
  let next = 303;
  for (const [h] of [...extra].sort((a, b) => b[1] - a[1])) table.set(h, next++);
  // Điểm cùng màu viền nằm TRÊN áo (chi tiết kẻ tối trên vải) không dùng 000 mà có mã 3xx riêng của áo: màu viền hay gặp nhất tại các vị trí áo
  const outCnt = new Map<string, number>();
  for (const m of cnt.values())
    for (const [h, n] of m) if (OUTLINE_LIKE.has(h) && !table.has(h)) outCnt.set(h, (outCnt.get(h) ?? 0) + n); // màu viền trùng tông áo (áo tối) thì vẫn là tông đó, không tạo mã mới
  const clothOutline = outCnt.size ? next++ : 0;
  for (const h of OUTLINE_LIKE) if (!table.has(h)) table.set(h, clothOutline);
  for (const [h, c] of table) if (c >= 303 && !OUTLINE_LIKE.has(h)) pal.colors[String(c)] = h;
  if (clothOutline) pal.colors[String(clothOutline)] = [...outCnt].sort((a, b) => b[1] - a[1])[0]![0];
  for (const f of files) {
    // màu của mã chi tiết trong từng biến thể: đa số màu biến thể tại các vị trí mà kiểu _01 có màu đó
    const v = decodePng(readFileSync(new URL(f, DIR))),
      vote = new Map<number, Map<string, number>>();
    for (let i = 0; i < W * ref.h; i++) {
      const c = ref.codes[i]!;
      if ((c !== 301 && c !== 302) || !used(i)) continue;
      const code = table.get(hexAbs(i % W, (i / W) | 0));
      if (!code || code < 303) continue;
      const h = hex(v.rgba, (((i / W) | 0) * v.w + (i % W)) * 4);
      if (!h) continue;
      const m = vote.get(code) ?? new Map();
      m.set(h, (m.get(h) ?? 0) + 1);
      vote.set(code, m);
    }
    for (const [code, m] of vote)
      pal.variants[f.slice(10, 12)]![String(code)] = [...m].sort((a, b) => b[1] - a[1])[0]![0];
  }
  const shapes: Record<string, string[]> = {},
    skipped: string[] = [],
    outPos: Record<string, [number, number][]> = {};
  let changed = 0;
  for (const [k, rowsS] of Object.entries(refShape.shapes)) {
    const [fx, fy] = k.split(",").map(Number) as [number, number];
    const nw = rowsS.map(parseRow),
      orig = Array.from({ length: 32 }, (_, y) =>
        Array.from({ length: 16 }, (_, x) => ref.codes[(fy * 32 + y) * W + fx * 16 + x]!),
      );
    const O = zoneOf(orig),
      N = zoneOf(nw);
    let best = -1,
      bestD = -1;
    if (N.length === O.length + 1)
      for (let d = 0; d < O.length; d++) {
        let sc = 0;
        N.forEach((ny, j) => {
          const oy = O[j <= d ? j : j - 1]!;
          for (let x = 0; x < 16; x++) if (nw[ny]![x] === orig[oy]![x]) sc++;
        });
        if (sc > best) {
          best = sc;
          bestD = d;
        }
      }
    const total = N.length * 16;
    if (bestD < 0 || best < total * 0.6) {
      skipped.push(`${k}(${O.length}->${N.length})`);
      shapes[k] =
        fix19[k]?.map((r) =>
          parseRow(r)
            .map((c) => (c >= 303 && c < 400 ? (c === 305 ? 302 : 301) : c))
            .map(tok)
            .join(" "),
        ) ?? rowsS;
      continue;
    }
    N.forEach((ny, j) => {
      const oy = O[j <= bestD ? j : j - 1]!;
      for (let x = 0; x < 16; x++) {
        const c = nw[ny]![x]!;
        if (c !== 301 && c !== 302) continue;
        const oc = orig[oy]![x]!;
        if (oc !== 301 && oc !== 302) continue;
        const n2 = table.get(hexAbs(x + fx * 16, oy + fy * 32));
        if (n2 !== undefined && n2 !== c) {
          nw[ny]![x] = n2;
          changed++;
          if (n2 === clothOutline) {
            outPos[k] ??= [];
            outPos[k].push([ny, x]);
          }
        }
      }
    });
    shapes[k] = nw.map((r) => r.map(tok).join(" "));
  }
  return { shapes, skipped, changed, extras: extra.size, outPos, clothOutline };
}

for (const s of styles) {
  const id = `Outfit_${s}_01`,
    files = readdirSync(DIR)
      .filter((f) => f.startsWith(`Outfit_${s}_`))
      .sort();
  const base = mapOf(files[0]!),
    variants: Record<string, Record<string, string>> = {};
  for (const f of files) variants[f.slice(10, 12)] = mapOf(f).colors;
  if (process.env.VARIANTS_ONLY) {
    // chỉ thêm bảng màu các biến thể vào bảng màu có sẵn (không đụng khung, tờ mã gốc, màu chủ dự án đã chọn)
    const pf = new URL(`design/palettes/${id}.json`, root),
      cur = JSON.parse(readFileSync(pf, "utf8"));
    writeFileSync(pf, `${JSON.stringify({ ...cur, variants }, null, 1)}\n`);
    console.log(`${id}: ${files.length} biến thể màu`);
    continue;
  }
  const pal = {
    id,
    family: 4,
    colors: { ...base.colors, "000": OUTLINE },
    alias: { "#46465e": "000", "#565972": "000" },
    variants,
  };
  writeFileSync(new URL(`design/palettes/${id}.json`, root), `${JSON.stringify(pal, null, 1)}\n`);
  let shapes = refShape.shapes,
    detail = "";
  if ((process.env.DETAILS ?? "").split(",").includes(s)) {
    const r = transfer(s, files, pal);
    shapes = r.shapes;
    if (process.env.PATCH) {
      const cur = JSON.parse(readFileSync(new URL(`design/shapes/${id}.json`, root), "utf8"))
        .shapes as Record<string, string[]>;
      shapes = {};
      for (const [k, rows] of Object.entries(cur)) {
        const g = rows.map(parseRow);
        for (const [y, x] of r.outPos[k] ?? []) if (g[y]![x] === 0) g[y]![x] = r.clothOutline;
        shapes[k] = g.map((row) => row.map(tok).join(" "));
      }
    }
    detail = `; chi tiết: ${r.extras} màu phụ, ${r.changed} pixel đổi, ${r.skipped.length} khung không khớp [${r.skipped.join(" ")}]`;
    writeFileSync(new URL(`design/palettes/${id}.json`, root), `${JSON.stringify(pal, null, 1)}\n`);
  }
  {
    // tờ mã gốc của kiểu này, dựng từ ảnh gốc thật: màu -> mã trong bảng màu (ưu tiên cùng họ với mã Outfit_01_01 tại vị trí đó)
    const im = decodePng(readFileSync(new URL(files[0]!, DIR))),
      n = ref.w * ref.h,
      grid = new Array<number>(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const h = hex(im.rgba, (((i / ref.w) | 0) * im.w + (i % ref.w)) * 4);
      if (!h) continue;
      const r = ref.codes[i]!,
        fam = r < 0 ? -1 : (r / 100) | 0,
        all = Object.entries(pal.colors)
          .filter(([, v]) => v === h)
          .map(([c]) => +c);
      grid[i] =
        all.find((c) => ((c / 100) | 0) === fam) ?? (OUTLINE_LIKE.has(h) ? 0 : (all[0] ?? (r >= 0 ? r : 0))); // màu viền nhạt trùng tông áo thì vẫn là tông áo
    }
    writeFileSync(
      new URL(`assets-private/codes/${id}.codes.json`, root),
      JSON.stringify({ w: ref.w, h: ref.h, codes: grid }),
    );
  }
  const out = new URL(`design/shapes/${id}.json`, root);
  const note = `Khung dáng mới của ${id}: sao từ khung đã vẽ tay của Outfit_01_01 (chỉ đổi bảng màu), scripts/build-outfits.ts. Chi tiết riêng của kiểu cần sửa tay trong Item Lab.`;
  const status =
    existsSync(out) && !process.env.FORCE_SHAPES
      ? "giữ file khung hiện có"
      : (writeFileSync(out, `${JSON.stringify({ note, shapes }, null, 1)}\n`), "ghi khung");
  console.log(
    `${id}: ${files.length} màu; ${CODES.map((c) => `${c}=${pal.colors[String(c) as keyof typeof pal.colors]}`).join(" ")}; chi tiết lệch: ${base.stray.join(" ") || "không"}; ${status}${detail}`,
  );
}
