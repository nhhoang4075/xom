// Dựng khung nháp dáng mới cho một món (áo, tóc) để người sửa tay tiếp, và ảnh kiểm.
// Nháp = đúng kế hoạch chèn hàng mà thân trần đã dùng (cùng hàng), chân quần lấy từ khung chân vẽ tay. Chỉ là điểm xuất phát:
// kết quả được duyệt và sửa từng khung (design/shapes/<món>.json), không phải thuật toán chung cuối cùng.
// Dùng: bun scripts/draft-item.ts <Món> [thư mục ảnh kiểm]
// Đặt REVIEW_ONLY=1 để chỉ dựng ảnh kiểm từ design/shapes/<món>.json hiện có (không ghi đè phần đã sửa tay).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { deflateSync } from "node:zlib";

const D = new URL("../design/", import.meta.url).pathname,
  CODES = new URL("../assets-private/codes/", import.meta.url).pathname;
class ImageDataShim {
  data: Uint8ClampedArray;
  constructor(
    public width: number,
    public height: number,
    d?: Uint8ClampedArray,
  ) {
    this.data = d ?? new Uint8ClampedArray(width * height * 4);
  }
}
(globalThis as any).window = globalThis;
(globalThis as any).ImageData = class extends ImageDataShim {
  constructor(a: any, b: any, c?: any) {
    if (typeof a === "number") super(a, b);
    else super(b, c, a);
  }
};
(globalThis as any).document = { createElement: () => ({ getContext: () => ({}) }) };
(globalThis as any).fetch = async (u: string) => ({
  ok: true,
  json: async () => JSON.parse(readFileSync(D + u.split("?")[0], "utf8")),
});
for (const f of ["reshape.js", "leg-template.js", "codes.js"])
  runInThisContext(readFileSync(D + f, "utf8"), { filename: f });
const R = (globalThis as any).XomReshape,
  L = (globalThis as any).XomLegs,
  C = (globalThis as any).XomCodes;
await L.load();

const id = process.argv[2],
  reviewDir = process.argv[3],
  W = 384,
  H = 96;
const sheetOf = (n: string) =>
  Int16Array.from(JSON.parse(readFileSync(`${CODES}${n}.codes.json`, "utf8")).codes);
const pal = (n: string) => JSON.parse(readFileSync(`${D}palettes/${n}.json`, "utf8"));
const image = (rgba: Uint8ClampedArray) =>
  new (globalThis as any).ImageData(new Uint8ClampedArray(rgba), W, H);

// thân trần chuẩn (Body_02): cùng các bước như Sprite Lab / Item Lab
const bp = pal("Body_02"),
  src = image(C.render(sheetOf("Body_02"), bp, "")),
  eyes = C.render(sheetOf("Eyes_01"), bp, "");
for (let i = 0; i < W * H; i++)
  if (eyes[i * 4 + 3]) for (let k = 0; k < 4; k++) src.data[i * 4 + k] = eyes[i * 4 + k];
const plan = R.planData(src, 2, 1);
const bare = R.reshapeData(src, 2, 1, true);
const fakeCanvas = {
  width: W,
  getContext: () => ({
    getImageData: (_x: number, y: number, _w: number, h: number) => ({
      data: src.data.slice(y * W * 4, (y + h) * W * 4),
    }),
  }),
};
L.applyNative(bare, W, R.OUTLINE, L.bodyRamps(fakeCanvas));
C.applyShapes(bare, W, JSON.parse(readFileSync(`${D}shapes/body-hand.json`, "utf8")).shapes, bp, "Body_02");
L.mirrorRight(bare, W);
L.unifyOutline(bare, R.OUTLINE);

// nháp: mã của món qua kế hoạch chèn hàng của thân; áo thì chân quần lấy từ khung chân vẽ tay
const codeImg = new (globalThis as any).ImageData(W, H);
sheetOf(id).forEach((c, i) => {
  if (c >= 0) {
    codeImg.data[i * 4] = c & 255;
    codeImg.data[i * 4 + 1] = c >> 8;
    codeImg.data[i * 4 + 3] = 255;
  }
});
const out = R.applyPlan(codeImg, plan);
if (id.startsWith("Outfit")) L.legsToCodes(out, W);
const draft = new Int16Array(W * H);
for (let i = 0; i < W * H; i++)
  draft[i] = out.data[i * 4 + 3] ? out.data[i * 4] | (out.data[i * 4 + 1] << 8) : C.EMPTY;

C.snapCodes(draft, pal(id).colors); // chân quần mẫu có thang 4 bậc: kéo về mã món thật sự có
let shapes: Record<string, string[]> = {};
for (const fy of [1, 2])
  for (const d of [1, 2, 3])
    for (let i = 0; i < 6; i++) {
      const fx = d * 6 + i,
        g = new Int16Array(512);
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 16; x++) g[y * 16 + x] = draft[(fy * 32 + y) * W + fx * 16 + x];
      shapes[`${fx},${fy}`] = C.codesToShape(g);
    }
if (process.env.REVIEW_ONLY) shapes = JSON.parse(readFileSync(`${D}shapes/${id}.json`, "utf8")).shapes;
else
  writeFileSync(
    `${D}shapes/${id}.json`,
    `${JSON.stringify({ note: "Khung dáng mới của món bằng mã nghĩa pixel. Nháp sinh bởi scripts/draft-item.ts rồi sửa tay từng khung.", shapes }, null, 1)}\n`,
  );
console.log(Object.keys(shapes).length, "khung nháp ->", `design/shapes/${id}.json`);

if (reviewDir) {
  // ảnh kiểm: hàng nhún và chạy, 4 hướng x 6 khung, thân trần nền + món, phóng 5
  const items = C.render(C.composeItem(sheetOf(id), shapes, W), pal(id), "");
  const Z = 5,
    cols = 24,
    w = cols * 16 * Z,
    h = 2 * 32 * Z,
    img = new Uint8Array(w * h * 4);
  for (let i = 0; i < img.length; i += 4) {
    img[i] = 233;
    img[i + 1] = 230;
    img[i + 2] = 241;
    img[i + 3] = 255;
  }
  const put = (rgba: ArrayLike<number>, sx: number, sy: number) => {
    const a = rgba[sy * 4 + 3 + sx * 4 - sy * 4];
    void a;
  };
  void put;
  for (let fy = 1; fy <= 2; fy++)
    for (let fx = 0; fx < 24; fx++)
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 16; x++) {
          const s = ((fy * 32 + y) * W + fx * 16 + x) * 4;
          for (const [buf, alpha] of [
            [bare.data, 0.45],
            [items, 1],
          ] as const) {
            const a = (buf[s + 3] / 255) * alpha;
            if (!a) continue;
            for (let dy = 0; dy < Z; dy++)
              for (let dx = 0; dx < Z; dx++) {
                const p = (((fy - 1) * 32 * Z + y * Z + dy) * w + (fx * 16 + x) * Z + dx) * 4;
                for (let k = 0; k < 3; k++) img[p + k] = buf[s + k] * a + img[p + k] * (1 - a);
              }
          }
        }
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const b = Buffer.alloc(12 + d.length);
    b.writeUInt32BE(d.length, 0);
    b.write(t, 4, "ascii");
    d.copy(b, 8);
    b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length);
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
    Buffer.from(img.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  mkdirSync(reviewDir, { recursive: true });
  writeFileSync(
    `${reviewDir}/${id}-nhap.png`,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
