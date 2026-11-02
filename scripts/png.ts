// Đọc PNG 8 bit (RGB hoặc RGBA, không xen kẽ) thành RGBA, đủ cho sheet LimeZu; không phụ thuộc thư viện ngoài.
import { inflateSync } from "node:zlib";

export function decodePng(buf: Buffer) {
  let p = 8,
    w = 0,
    h = 0,
    ct = 0;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p),
      type = buf.toString("ascii", p + 4, p + 8),
      body = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      ct = body[9];
      if (body[8] !== 8 || body[12] !== 0) throw new Error("PNG: chỉ nhận 8 bit không xen kẽ");
    }
    if (type === "IDAT") idat.push(body);
    p += 12 + len;
  }
  const bpp =
    ct === 6
      ? 4
      : ct === 2
        ? 3
        : (() => {
            throw new Error(`PNG: kiểu màu ${ct} chưa hỗ trợ`);
          })();
  const raw = inflateSync(Buffer.concat(idat)),
    stride = w * bpp,
    px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)],
      line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)),
      o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[o + x - bpp] : 0,
        b = y ? px[o - stride + x] : 0,
        c = x >= bpp && y ? px[o - stride + x - bpp] : 0;
      const pr =
        f === 0
          ? 0
          : f === 1
            ? a
            : f === 2
              ? b
              : f === 3
                ? (a + b) >> 1
                : (() => {
                    const q = a + b - c,
                      pa = Math.abs(q - a),
                      pb = Math.abs(q - b),
                      pc = Math.abs(q - c);
                    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
                  })();
      px[o + x] = (line[x] + pr) & 255;
    }
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = px[i * bpp + k];
    rgba[i * 4 + 3] = bpp === 4 ? px[i * 4 + 3] : 255;
  }
  return { w, h, rgba };
}
