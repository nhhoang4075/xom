// Chân mẫu: các khung chân chủ dự án vẽ tay (leg-templates.json, sinh bởi scripts/extract-leg-templates.ts)
// được tô lại màu theo từng outfit rồi đè lên phần chân của hình ghép. Chỉ đúng với dáng Chân +2 / Thân +1.
(function () {
  const W = 96, FW = 16, FH = 32;
  // khung đứng yên hướng xuống của sheet LimeZu gốc: lấy màu quần và giày của outfit
  const REF = { col: 20, row: 1 };
  const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

  let data = null, fixes = {};
  async function load() {
    if (!data) {
      data = await (await fetch("leg-templates.json", { cache: "no-store" })).json();
      try { fixes = (await (await fetch("leg-template-fixes.json", { cache: "no-store" })).json()).fixes; } catch (e) { fixes = {}; }
    }
    return data;
  }

  // Từ sheet outfit gốc (canvas 896x656): "pants" kèm bảng màu quần 4 bậc và giày 2 bậc (tối → sáng),
  // hoặc "skirt" khi hàng giày liền một khối (váy, đầm: chưa có mẫu, dùng kết quả tự động).
  function rampsOf(sheet) {
    const g = sheet.getContext("2d", { willReadFrequently: true });
    const d = g.getImageData(REF.col * FW, REF.row * FH, FW, FH).data;
    const at = (x, y) => { const p = (y * FW + x) * 4; return d[p + 3] ? [d[p], d[p + 1], d[p + 2]] : null; };
    // viền = màu nhiều nhất ở hàng đáy
    const count = (rows, skip) => {
      const m = new Map();
      for (const y of rows) for (let x = 0; x < FW; x++) { const c = at(x, y); if (!c) continue; const k = c.join(","); if (k === skip) continue; m.set(k, (m.get(k) || 0) + 1); }
      return [...m].sort((a, b) => b[1] - a[1]).map(([k]) => k.split(",").map(Number));
    };
    const bottom = count([31], "");
    if (!bottom.length) return null;
    const outline = bottom[0].join(",");
    let gap = false;
    { let first = -1, last = -1; for (let x = 0; x < FW; x++) if (at(x, 30)) { if (first < 0) first = x; last = x; }
      for (let x = first; x <= last; x++) if (!at(x, 30)) gap = true; }
    if (!gap) return { kind: "skirt" };
    const pick = (list, n) => list.slice(0, n).sort((a, b) => lum(a) - lum(b));
    // giày = hàng 30-31; quần = hai hàng sát giày (28-29), bỏ màu trùng giày để không lẫn màu áo/giày
    const shoeAll = count([30, 31], outline), shoe = pick(shoeAll, 2);
    const isShoe = new Set(shoe.map((c) => c.join(",")));
    const pantsAll = count([28, 29], outline);
    const pants = pick(pantsAll.filter((c) => !isShoe.has(c.join(","))).length ? pantsAll.filter((c) => !isShoe.has(c.join(","))) : pantsAll, 4);
    if (!pants.length) return null;
    const ramp = (arr, n) => Array.from({ length: n }, (_, i) => arr[Math.round((i * (arr.length - 1)) / (n - 1))] || arr[arr.length - 1]);
    const shoes = shoe.length ? shoe : [pants[0]];
    return { kind: "pants", pants: ramp(pants, 4), shoe: ramp(shoes, 2) };
  }

  // Mẫu cho khung Xóm: idle dùng mẫu của khung đầu cho cả 4 khung (chân đứng yên khi người nhún),
  // walk dùng đúng mẫu của khung gốc tương ứng; khung chưa có mẫu thì để thuật toán tự động.
  function framesFor(map, A) {
    const out = [];
    for (const key of A.KEYS) {
      const e = map.entries[key]; if (!e) continue;
      const kind = key.split(".")[0];
      if (kind !== "idle" && kind !== "walk") continue;
      for (let f = 0; f < Math.min(e.frames, 6); f++) {
        let t = data.templates[`${e.col + f},${e.row}`];
        if (!t && kind === "idle")   // idle: chân đứng yên, dùng mẫu vẽ tay có sẵn của hướng đó cho mọi khung
          for (let k = 0; k < 6 && !t; k++) t = data.templates[`${e.col + k},${e.row}`];
        if (t) out.push({ xc: f, xr: A.xomRow(key), t, flip: !!e.flipX });
      }
    }
    return out;
  }

  const ROLE_INDEX = { a: 0, b: 1, c: 2, d: 3 };
  // vẽ khung mẫu đã tô màu vào ImageData img (rộng iw): khung có góc trái-trên (ox, oy); flip = lật ngang
  function stamp(img, iw, ox, oy, t, flip, ramps, outline) {
    t.rows.forEach((row, i) => {
      for (let x = 0; x < FW; x++) {
        const ch = row[x]; if (ch === ".") continue;
        const c = ch === "o" ? outline : ch === "x" ? ramps.shoe[0] : ch === "y" ? ramps.shoe[1] : ramps.pants[ROLE_INDEX[ch]];
        const p = ((oy + t.r0 + i) * iw + ox + (flip ? FW - 1 - x : x)) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
    });
  }
  // xoá phần chân (từ hàng r0 trở xuống) của khung có góc (ox, oy)
  function wipe(img, iw, ox, oy, t) {
    for (let y = oy + t.r0; y < oy + FH; y++) for (let x = ox; x < ox + FW; x++) img.data[(y * iw + x) * 4 + 3] = 0;
  }
  // sheet Xóm: ImageData mới chỉ chứa các khung mẫu đã tô màu; ramps.kind phải là "pants"
  function paint(frames, ramps, outline, size) {
    const img = new ImageData(W, size);
    for (const { xc, xr, t, flip } of frames) stamp(img, W, xc * FW, xr * FH, t, flip, ramps, outline);
    return img;
  }
  function clear(d, frames) { for (const { xc, xr, t } of frames) wipe(d, W, xc * FW, xr * FH, t); }

  // Thân trần (không áo): chân là da. Vai trò quần/giày của mẫu → màu thân: a,b = quần lót, c = bóng da, d = da, giày = bóng da.
  // Thân trần: màu da = màu nhiều nhất của sheet thân, bóng da = màu nhiều thứ hai (bỏ viền #3a3a50 và #46465e).
  function bodyRamps(sheet) {
    const d = sheet.getContext("2d", { willReadFrequently: true }).getImageData(0, FH, sheet.width, 2 * FH).data, m = new Map();
    for (let p = 0; p < d.length; p += 4) {
      if (!d[p + 3]) continue;
      const k = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2];
      if (k === 0x3a3a50 || k === 0x46465e) continue;
      m.set(k, (m.get(k) || 0) + 1);
    }
    const [skin, shade] = [...m].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => [k >> 16, (k >> 8) & 255, k & 255]);
    return { skin, shade };
  }
  // Đổi vai trò quần/giày của mẫu (vẽ trên Alex) thành thân trần. Quy tắc rút ra từ cặp khung 3,0 của Alex và Body_02 do chủ dự án vẽ tay:
  // c,d (quần) → da; x,y (giày) → bóng da; a,b (quần tối) → viền nếu sát khe giữa hai chân, còn lại → da;
  // viền nằm giữa hai mảng màu (đường may quần) → da; viền đáy đũng quần (phía dưới là trống) → bỏ.
  // Trả về chuỗi: S da, H bóng da, O viền, . trống. Mẫu chỉ có các hàng từ r0 trở xuống.
  function bareRows(rows) {
    const n = rows.length, at = (y, x) => (y >= 0 && y < n && x >= 0 && x < FW ? rows[y][x] : "."), trans = (y, x) => y >= n || at(y, x) === ".";
    const colour = (y, x) => { const c = at(y, x); return c !== "." && c !== "o"; };
    const crotch = new Set();
    for (let y = 0; y < n; y++) for (let x = 0; x < FW; x++) {
      if (rows[y][x] !== "a" && rows[y][x] !== "b") continue;
      let gap = false;
      for (let yy = y + 1; yy <= y + 3 && !gap; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (trans(yy, xx) || xx < 0 || xx >= FW) { gap = true; break; }
      if (gap) crotch.add(y * FW + x);
    }
    return rows.map((row, y) => Array.from(row, (c, x) => {
      if (c === ".") return ".";
      if (c === "c" || c === "d") return "S";
      if (c === "x" || c === "y") return "H";
      if (c === "a" || c === "b") return crotch.has(y * FW + x) ? "O" : "S";
      if (crotch.has((y - 1) * FW + x) && trans(y + 1, x)) return ".";
      return colour(y, x - 1) && colour(y, x + 1) ? "S" : "O";
    }).join(""));
  }
  // Áp mẫu chân lên sheet LimeZu gốc (bố cục native, ImageData rộng iw) cho các khung có mẫu: hàng 1 (nhún) và 2 (chạy).
  function applyNative(img, iw, outline, ramps) {
    let n = 0;
    for (const [key, t] of Object.entries(data.templates)) {
      const [col, row] = key.split(",").map(Number), ox = col * FW, oy = row * FH;
      wipe(img, iw, ox, oy, t);
      bareRows(t.rows).forEach((r, i) => {
        for (let x = 0; x < FW; x++) {
          const ch = r[x]; if (ch === ".") continue;
          const c = ch === "O" ? outline : ch === "H" ? ramps.shade : ramps.skin, p = ((oy + t.r0 + i) * iw + ox + x) * 4;
          img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
        }
      });
      n++;
      for (const [x, y, op] of fixes[key] || []) {
        const p = ((oy + y) * iw + ox + x) * 4, d = img.data;
        const isOutline = d[p + 3] && d[p] === outline[0] && d[p + 1] === outline[1] && d[p + 2] === outline[2];
        if (op === "clear" && isOutline) d[p + 3] = 0;
        else if (op === "outline" && !d[p + 3]) { d[p] = outline[0]; d[p + 1] = outline[1]; d[p + 2] = outline[2]; d[p + 3] = 255; }
        else if (op === "shade" && isOutline) { const c = ramps.shade; d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; }
      }
    }
    return n;
  }

  const OLD_OUTLINE = [0x46, 0x46, 0x5e];

  // Hướng phải = hướng trái lật ngang (native: phải cột 0–5, trái cột 12–17) cho hàng nhún (1) và chạy (2);
  // hàng đứng chỉ có 4 khung ở cột 0–3 (phải, lên, trái, xuống): khung phải (0,0) lật từ khung trái (2,0).
  function mirrorRight(img, iw) {
    const flip = (sc, sr, dc, dr) => { for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const s = ((sr * FH + y) * iw + sc * FW + x) * 4, p = ((dr * FH + y) * iw + dc * FW + (FW - 1 - x)) * 4;
      for (let k = 0; k < 4; k++) img.data[p + k] = img.data[s + k];
    } };
    flip(2, 0, 0, 0);
    for (const row of [1, 2]) for (let i = 0; i < 6; i++) flip(12 + i, row, i, row);
  }
  // Viền một màu duy nhất: #46465e (viền nhạt) → viền chuẩn.
  function unifyOutline(img, outline) {
    const d = img.data;
    for (let p = 0; p < d.length; p += 4) if (d[p + 3] && d[p] === OLD_OUTLINE[0] && d[p + 1] === OLD_OUTLINE[1] && d[p + 2] === OLD_OUTLINE[2]) { d[p] = outline[0]; d[p + 1] = outline[1]; d[p + 2] = outline[2]; }
  }

  // Chân của áo theo dáng chuẩn, làm trên ảnh mang mã (R thấp, G cao, A có pixel): xoá phần chân của áo từ hàng r0 và vẽ lại
  // bằng khung chân mẫu chủ dự án vẽ tay, vai trò → mã: viền o→000, quần tối→sáng a,b,c,d→404,403,402,401, giày x,y→502,501.
  // Hướng Phải lật từ hướng Trái; khung nhún chưa có mẫu dùng mẫu đầu tiên của hướng đó (chân đứng yên khi người nhún).
  const ROLE_CODE = { o: 0, a: 404, b: 403, c: 402, d: 401, x: 502, y: 501 };
  function legsToCodes(img, iw) {
    let n = 0;
    for (let row = 1; row <= 2; row++) for (let col = 0; col < 24; col++) {
      const dir = (col / 6) | 0, flip = dir === 0, sc = flip ? col + 12 : col, base = flip ? 12 : dir * 6;
      let t = data.templates[`${sc},${row}`];
      for (let k = 0; k < 6 && !t && row === 1; k++) t = data.templates[`${base + k},${row}`];
      if (!t) continue;
      for (let y = t.r0; y < FH; y++) for (let x = 0; x < FW; x++) img.data[(((row * FH + y) * iw) + col * FW + x) * 4 + 3] = 0;
      t.rows.forEach((r, i) => {
        for (let x = 0; x < FW; x++) {
          const ch = r[x]; if (ch === ".") continue;
          const c = ROLE_CODE[ch], p = (((row * FH + t.r0 + i) * iw) + col * FW + (flip ? FW - 1 - x : x)) * 4;
          img.data[p] = c & 255; img.data[p + 1] = c >> 8; img.data[p + 2] = 0; img.data[p + 3] = 255;
        }
      });
      n++;
    }
    return n;
  }
  window.XomLegs = { load, rampsOf, framesFor, paint, clear, applyNative, bodyRamps, legsToCodes, mirrorRight, unifyOutline };
})();
