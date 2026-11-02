// Đổi dáng nhân vật LimeZu (sheet khung 16x32) bằng cách chèn hàng pixel, dùng chung cho world-limezu.html và sprite-lab.html.
// - Thân: chèn đúng số hàng đã chọn. Ưu tiên hàng "trơn" (gần giống hàng kề, không phải dải viền tối) để hoạ tiết ít lộ;
//   không có hàng trơn thì lấy hàng ít khác hàng kề nhất. Hoạ tiết bị lặp thì sửa tay trong sprite-lab.
// - Chân: đứng/nhún nhân đôi ống quần ngay trên giày (chân đứng yên khi người nhún); chạy thì nhân đôi hàng hẹp nhất
//   của vùng quần, và ở khung sải chân ngang thì hai chân dạt ra theo đường chéo thay vì thành một khối.
// - Viền: mọi điểm sát nền tô màu viền tile tường; viền dưới dày 2 px thì điểm phía trong lấy màu điểm ngay trên.
// - Sửa tay: lưu theo nhân vật + dáng + khung trong localStorage, đè lên kết quả tự động.
(function () {
  const OUTLINE = [0x3a, 0x3a, 0x50];
  const EDITS_KEY = "xom.sprite-edits.v1";

  function pixelsOf(src) {
    const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(src, 0, 0);
    return g.getImageData(0, 0, src.width, src.height);
  }

  // hướng của khung: hàng 0 đứng yên (cột = hướng), hàng 1 idle và hàng 2 chạy (6 khung mỗi hướng)
  const dirOf = (row, col) => row === 0 ? (col < 4 ? col : -1) : (row <= 2 && col < 24 ? Math.floor(col / 6) : -1);

  // Bố cục mặc định = sheet LimeZu bản Free: hàng 0 đứng yên (cột = hướng), hàng 1 idle, hàng 2 chạy.
  // Bố cục khác (vd. sheet 6x13 của Xóm) truyền opts: dirOf(row,col)->hướng|-1, kind(row)->"run"|"sit"|"stand",
  // anchor(d)->[cx,cy] (khung chuẩn của hướng d), splitDir(d)->true nếu hướng thấy hai chân cạnh nhau.
  const DEFAULT_OPTS = {
    dirOf,
    kind: (row) => (row === 2 ? "run" : "stand"),
    anchor: (d) => [d * 16, 0],
    splitDir: (d) => d === 0 || d === 2,
  };

  // Bước 1: TÍNH kế hoạch chèn hàng cho từng khung (chỉ đọc ảnh tham chiếu inp). Kế hoạch gồm, mỗi khung:
  // cnt[r] = số lần hàng r được lặp (1 = giữ nguyên), split = {r, mid} khi sải chân dạt chéo.
  // Kế hoạch dùng được cho nhiều ảnh cùng bố cục (từng lớp riêng) để mọi lớp chèn đúng cùng các hàng.
  function planData(inp, legs, torso, opts) {
    opts = Object.assign({}, DEFAULT_OPTS, opts || {});
    const W = inp.width, H = inp.height, D = inp.data;
    const px = (x, y) => (y * W + x) * 4;
    const cell = (cx, cy) => {
      const op = (x, y) => D[px(cx + x, cy + y) + 3] > 0;
      const same = (x, a, b) => {
        const p = px(cx + x, cy + a), q = px(cx + x, cy + b);
        if (D[p + 3] === 0 && D[q + 3] === 0) return true;
        return D[p] === D[q] && D[p + 1] === D[q + 1] && D[p + 2] === D[q + 2] && D[p + 3] === D[q + 3];
      };
      const diff = (a, b) => { if (Math.min(a, b) < 0 || Math.max(a, b) > 31) return 16; let n = 0; for (let x = 0; x < 16; x++) if (!same(x, a, b)) n++; return n; };
      const dark = (r) => { let n = 0; for (let x = 1; x < 15; x++) { const p = px(cx + x, cy + r); if (D[p + 3] && 0.3 * D[p] + 0.59 * D[p + 1] + 0.11 * D[p + 2] < 80) n++; } return n; };
      const clean = (r) => r >= 0 && r < 32 && Math.min(diff(r, r - 1), diff(r, r + 1)) <= 3 && dark(r) <= 4;
      const score = (r) => diff(r, r - 1) + diff(r, r + 1) + 3 * dark(r);
      const width = (r) => { let n = 0; for (let x = 0; x < 16; x++) if (op(x, r)) n++; return n; };
      let top = -1, bot = -1;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) if (op(x, y)) { if (top < 0) top = y; bot = y; break; }
      return { op, clean, score, width, top, bot };
    };
    // n hàng trong dải [lo, hi]: hàng trơn trước, thiếu thì lấy hàng điểm thấp nhất
    const choose = (c, lo, hi, n) => {
      const band = []; for (let r = lo; r <= hi; r++) band.push(r);
      band.sort((a, b) => (c.clean(b) - c.clean(a)) || c.score(a) - c.score(b) || a - b);
      const res = []; for (let k = 0; k < n; k++) res.push(band[k % band.length]);
      return res;
    };
    const nearClean = (c, m) => { for (const r of [m, m + 1, m - 1]) if (c.clean(r)) return r; return m; };
    const anchor = [0, 1, 2, 3].map((d) => {
      const [ax, ay] = opts.anchor(d);
      const c = cell(ax, ay);
      return { top: c.top, bot: c.bot, torso: choose(c, c.bot - 8, c.bot - 5, Math.abs(torso)) };
    });
    const cells = [];
    for (let cy = 0; cy + 32 <= H; cy += 32) for (let cx = 0; cx + 16 <= W; cx += 16) {
      const c = cell(cx, cy), row = cy / 32, col = cx / 16, d = opts.dirOf(row, col), kind = opts.kind(row);
      const cnt = new Array(32).fill(1);
      let split = null;
      if (c.bot >= 8 && d >= 0) {
        const a = anchor[d], sh = c.top - a.top;   // thân dời theo đỉnh đầu
        for (const m of a.torso) {
          const r = torso > 0 ? nearClean(c, m + sh) : m + sh;
          if (r >= 0 && r < 32) cnt[r] = torso > 0 ? cnt[r] + 1 : 0;
        }
        if (kind !== "sit") {                                   // ngồi: chân không dài ra
          let leg = c.bot - 2;                                  // đứng/nhún: ống quần ngay trên giày
          if (kind === "run") {                                 // chạy: hàng hẹp nhất của vùng quần (dời theo nảy)
            const lo = Math.min(a.bot - 2 + sh, c.bot - 2);
            for (let r = lo; r <= c.bot - 2; r++) if (c.width(r) < c.width(leg) || (c.width(r) === c.width(leg) && r > leg)) leg = r;
          }
          if (legs > 0) {
            cnt[leg] += legs;
            let x0 = -1, x1 = -1; for (let x = 0; x < 16; x++) if (c.op(x, leg)) { if (x0 < 0) x0 = x; x1 = x; }
            if (kind === "run" && opts.splitDir(d) && x0 >= 0 && x1 - x0 >= 8) split = { r: leg, mid: (x0 + x1 + 1) >> 1 };
          } else if (legs < 0) cnt[leg] = 0;
        }
      }
      const rows = []; let spread = 0;
      for (let r = 0; r < 32; r++) for (let k = 0; k < cnt[r]; k++) {
        if (split && r === split.r && k > 0) spread = (k + 1) >> 1;   // sải chân: mỗi 2 hàng chèn dạt ra 1 px
        rows.push([r, spread]);
      }
      const keep = rows.slice(Math.max(0, rows.length - 32));
      cells.push({ cx, cy, keep, off: 32 - keep.length, split, cnt });
    }
    return { W, H, cells };
  }

  // Bước 2: ÁP kế hoạch lên một ảnh cùng bố cục (ảnh tham chiếu hoặc một lớp riêng). Không vẽ viền.
  function applyPlan(inp, plan) {
    const W = inp.width, D = inp.data;
    const out = new ImageData(W, inp.height), O = out.data;
    const px = (x, y) => (y * W + x) * 4;
    for (const { cx, cy, keep, off, split } of plan.cells) {
      keep.forEach(([r, sp], i) => {
        for (let x = 0; x < 16; x++) {
          const a = px(cx + x, cy + r);
          if (sp && !D[a + 3]) continue;
          const nx = !sp ? x : x < split.mid ? x - sp : x + sp;
          if (nx < 0 || nx > 15) continue;
          const b = px(cx + nx, cy + off + i);
          O[b] = D[a]; O[b + 1] = D[a + 1]; O[b + 2] = D[a + 2]; O[b + 3] = D[a + 3];
        }
      });
    }
    return out;
  }

  // Bước 3: viền đều một màu quanh hình ghép (làm trên ảnh đã chồng, từng khung 16x32). Sửa tại chỗ.
  // skipThick: bỏ quy tắc "viền dưới dày 2 px" (dành cho hình ghép từ món đã vẽ tay: viền trong của món là chủ ý, quy tắc này sẽ xoá cả viền trong chân quần)
  function outlineData(out, outlineColor, skipThick) {
    const OL = outlineColor || OUTLINE;
    const W = out.width, H = out.height, O = out.data;
    const px = (x, y) => (y * W + x) * 4;
    for (let cy = 0; cy + 32 <= H; cy += 32) for (let cx = 0; cx + 16 <= W; cx += 16) {
      const alpha = (x, y) => x < 0 || y < 0 || x > 15 || y > 31 ? 0 : O[px(cx + x, cy + y) + 3];
      const isOut = (x, y) => { const p = px(cx + x, cy + y); return O[p + 3] && O[p] === OL[0] && O[p + 1] === OL[1] && O[p + 2] === OL[2]; };
      const edge = [];
      for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++)
        if (alpha(x, y) && (!alpha(x + 1, y) || !alpha(x - 1, y) || !alpha(x, y + 1) || !alpha(x, y - 1))) edge.push(px(cx + x, cy + y));
      for (const a of edge) { O[a] = OL[0]; O[a + 1] = OL[1]; O[a + 2] = OL[2]; O[a + 3] = 255; }
      // viền dưới dày 2 px (dưới tay, gấu áo): điểm phía trong lấy màu điểm ngay trên
      if (!skipThick) for (let y = 1; y < 31; y++) for (let x = 0; x < 16; x++) {
        if (!isOut(x, y) || !isOut(x, y + 1) || alpha(x, y + 2) || !alpha(x, y - 1) || isOut(x, y - 1)) continue;
        const a = px(cx + x, cy + y - 1), b = px(cx + x, cy + y);
        O[b] = O[a]; O[b + 1] = O[a + 1]; O[b + 2] = O[a + 2]; O[b + 3] = O[a + 3];
      }
    }
    return out;
  }

  function reshapeData(inp, legs, torso, outline) {
    const out = applyPlan(inp, planData(inp, legs, torso));
    return outline ? outlineData(out) : out;
  }

  // ---------- sửa tay ----------
  const shapeKey = (legs, torso, outline) => `${legs},${torso},${outline ? 1 : 0}`;
  function loadEdits() { try { return JSON.parse(localStorage.getItem(EDITS_KEY) || "{}"); } catch { return {}; } }
  function saveEdits(all) { try { localStorage.setItem(EDITS_KEY, JSON.stringify(all)); return true; } catch { return false; } }
  const encodeFrame = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };
  const decodeFrame = (b64) => { const s = atob(b64), a = new Uint8ClampedArray(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
  function frameBytes(data, fx, fy) {
    const a = new Uint8ClampedArray(16 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      const s = ((fy * 32 + y) * data.width + fx * 16 + x) * 4, d = (y * 16 + x) * 4;
      for (let k = 0; k < 4; k++) a[d + k] = data.data[s + k];
    }
    return a;
  }
  function putFrame(data, fx, fy, bytes) {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) {
      const d = ((fy * 32 + y) * data.width + fx * 16 + x) * 4, s = (y * 16 + x) * 4;
      for (let k = 0; k < 4; k++) data.data[d + k] = bytes[s + k];
    }
  }
  function applyEdits(data, name, legs, torso, outline, all = loadEdits()) {
    const frames = (all[name] || {})[shapeKey(legs, torso, outline)] || {};
    for (const [k, b64] of Object.entries(frames)) { const [fx, fy] = k.split(",").map(Number); putFrame(data, fx, fy, decodeFrame(b64)); }
    return data;
  }

  const toCanvas = (data) => { const c = document.createElement("canvas"); c.width = data.width; c.height = data.height; c.getContext("2d").putImageData(data, 0, 0); return c; };
  // name có thì đè thêm phần sửa tay đã lưu
  function reshape(src, legs, torso, outline, name) {
    const data = reshapeData(pixelsOf(src), legs, torso, outline);
    if (name) applyEdits(data, name, legs, torso, outline);
    return toCanvas(data);
  }

  window.XomReshape = { OUTLINE, EDITS_KEY, dirOf, pixelsOf, planData, applyPlan, outlineData, reshapeData, reshape, toCanvas, shapeKey, loadEdits, saveEdits, encodeFrame, decodeFrame, frameBytes, putFrame, applyEdits };
})();
