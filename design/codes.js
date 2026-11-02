// Mã nghĩa pixel (xem artifact "Mã nghĩa pixel"): mỗi pixel lưu ý nghĩa (viền, da, tóc…) thay vì màu; màu nằm ở bảng màu của từng món.
// Mã là số nguyên H N B (họ, nhóm, bậc): 000 viền ngoài, 101 da sáng, 102 da tối… Trong suốt = -1, ghi "..."; "***" chỉ có trong khung vẽ tay: giữ kết quả tự động.
// Chạy được cả ở trình duyệt (window.XomCodes) lẫn Bun (import).
(function (root) {
  const FW = 16, FH = 32;
  const EMPTY = -1, KEEP = -2;
  const token = (c) => (c === EMPTY ? "..." : c === KEEP ? "***" : String(c).padStart(3, "0"));
  const parse = (t) => (t === "..." ? EMPTY : t === "***" ? KEEP : +t);
  const hexOf = (r, g, b) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
  const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  // Màu viết #rrggbb, hoặc #rrggbbaa khi bán trong suốt (ví dụ bóng đổ).
  // bảng màu: { colors: {"000":"#3a3a50", "101":…}, alias?: {"#46465e":"000"} } — alias: màu cũ cùng nghĩa (viền nhạt = viền)
  function reverse(pal) {
    const m = new Map();
    for (const [code, hex] of Object.entries(pal.colors)) if (!m.has(hex)) m.set(hex, +code);
    for (const [hex, code] of Object.entries(pal.alias || {})) m.set(hex, +code);
    return m;
  }
  // RGBA → lưới mã (Int16Array, -1 trong suốt). Màu không có trong bảng thì báo lỗi, kèm toạ độ.
  function encode(rgba, w, h, pal, label = "") {
    const rev = reverse(pal), out = new Int16Array(w * h), bad = new Map();
    for (let i = 0; i < w * h; i++) {
      if (!rgba[i * 4 + 3]) { out[i] = EMPTY; continue; }
      const a = rgba[i * 4 + 3], hex = hexOf(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) + (a === 255 ? "" : a.toString(16).padStart(2, "0")), c = rev.get(hex);
      if (c === undefined) { if (!bad.has(hex)) bad.set(hex, [i % w, (i / w) | 0]); } else out[i] = c;
    }
    if (bad.size) throw new Error(`${label} màu không có mã: ${[...bad].map(([k, [x, y]]) => `${k} (${x},${y})`).join(", ")}`);
    return out;
  }
  // lưới mã → RGBA theo bảng màu. Mã không có trong bảng thì báo lỗi (không đoán).
  function render(codes, pal, label = "") {
    const out = new Uint8ClampedArray(codes.length * 4), miss = new Set();
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i]; if (c < 0) continue;
      const hex = pal.colors[token(c)]; if (!hex) { miss.add(token(c)); continue; }
      const [r, g, b] = rgbOf(hex); out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = hex.length > 7 ? parseInt(hex.slice(7, 9), 16) : 255;
    }
    if (miss.size) throw new Error(`${label} mã không có trong bảng màu: ${[...miss].join(" ")}`);
    return out;
  }
  // khung vẽ tay: { "col,row": ["... 000 …" (16 mã), … 32 hàng] } → Int16Array 16×32
  const shapeToCodes = (rows) => Int16Array.from(rows.flatMap((r) => r.split(" ").map(parse)));
  const codesToShape = (codes) => Array.from({ length: FH }, (_, y) => Array.from(codes.subarray(y * FW, (y + 1) * FW), token).join(" "));

  // Áp các khung vẽ tay đã tô màu lên sheet native (ImageData rộng iw): chỗ có mã hoặc "..." thì thay, chỗ "***" giữ nguyên.
  function applyShapes(img, iw, shapes, pal, label = "") {
    let n = 0;
    for (const [key, rows] of Object.entries(shapes)) {
      const [col, row] = key.split(",").map(Number), codes = shapeToCodes(rows), rgba = render(codes, pal, `${label} ${key}`);
      for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
        const s = y * FW + x; if (codes[s] === KEEP) continue;
        const p = ((row * FH + y) * iw + col * FW + x) * 4;
        for (let k = 0; k < 4; k++) img.data[p + k] = rgba[s * 4 + k];
      }
      n++;
    }
    return n;
  }

  // Món (áo, tóc) ở dáng mới: tờ mã gốc LimeZu (dáng cũ) đè bằng khung vẽ tay của món (mã thật thì thay, "***" giữ pixel gốc),
  // rồi hướng Phải = hướng Trái lật ngang (hàng nhún 1 và chạy 2). Không có thuật toán đổi dáng: khung chưa sửa vẫn là dáng cũ.
  function composeItem(orig, shapes, w = 384) {
    const out = Int16Array.from(orig);
    for (const [key, rows] of Object.entries(shapes || {})) {
      const [col, row] = key.split(",").map(Number), g = shapeToCodes(rows);
      for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (g[y * FW + x] !== KEEP) out[(row * FH + y) * w + col * FW + x] = g[y * FW + x];
    }
    for (const row of [1, 2]) for (let i = 0; i < 6; i++) for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++)
      out[(row * FH + y) * w + i * FW + x] = out[(row * FH + y) * w + (12 + i) * FW + (FW - 1 - x)];
    return out;
  }
  // Mã không có trong bảng màu của món (ví dụ 403 khi món chỉ có 401, 402) thì kéo về mã cùng nhóm gần nhất đang có.
  // Dùng cho khung vẽ tay / chân quần mẫu có thang 4 bậc nhưng món chỉ có vài tông.
  function snapCodes(codes, colors) {
    const have = Object.keys(colors).map(Number), cache = new Map();
    for (let i = 0; i < codes.length; i++) {
      const c = codes[i]; if (c < 0 || String(c).padStart(3, "0") in colors) continue;
      if (!cache.has(c)) { const same = have.filter((k) => (k / 100 | 0) === (c / 100 | 0)).sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b); cache.set(c, same.length ? same[0] : c); }
      codes[i] = cache.get(c);
    }
    return codes;
  }
  const snapShapes = (shapes, colors) => Object.fromEntries(Object.entries(shapes || {}).map(([k, rows]) => [k, codesToShape(snapCodes(shapeToCodes(rows), colors))]));
  root.XomCodes = { EMPTY, KEEP, token, parse, reverse, hexOf, rgbOf, encode, render, shapeToCodes, codesToShape, applyShapes, composeItem, snapCodes, snapShapes };
  if (typeof module !== "undefined") module.exports = root.XomCodes;
})(typeof window !== "undefined" ? window : globalThis);
