// Dùng chung cho avatar-layout.html và avatar-lab.html: bản đồ gán hàng/khung LimeZu -> hoạt ảnh Xóm,
// nạp ảnh, ghép sheet 6x13 theo spec/13-avatar.md §3.
(function () {
  const ROOT = "../assets-private/limezu-full/"; // phục vụ bởi static server ở thư mục gốc repo
  const MAP_KEY = "xom.avatar-map.v1";
  const DIRS = ["down", "left", "right", "up"];                 // thứ tự trong spritesheet (spec/13 §2)
  const DIR_VI = { down: "xuống", left: "trái", right: "phải", up: "lên" };
  // v1 chỉ làm idle và walk; ngồi/vẫy tay bỏ khỏi công cụ, hàng 8-12 của sheet để trống (TODO(spec/13 §2))
  const ANIMS = ["idle", "walk"];
  const ANIM_VI = { idle: "Đứng yên", walk: "Đi", sit: "Ngồi", wave: "Vẫy tay" };
  const FPS = { idle: 4, walk: 10, sit: 2, wave: 8 };           // khung/giây (spec/13 §2)
  const COLS = 6, ROWS = 13, FW = 16, FH = 32;
  // hàng bắt đầu của từng hoạt ảnh trong sheet Xóm (spec/13 §3); wave chỉ có hướng down
  const XOM_ROW0 = { idle: 0, walk: 4, sit: 8, wave: 12 };
  const XOM_FRAMES = { idle: 6, walk: 6, sit: 2, wave: 4 };
  const KEYS = [];
  for (const a of ANIMS) for (const d of a === "wave" ? ["down"] : DIRS) KEYS.push(a + "." + d);
  const xomRow = (key) => { const [a, d] = key.split("."); return XOM_ROW0[a] + DIRS.indexOf(d); };

  async function loadJson(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(url + " " + r.status); return r.json(); }
  const defaultMap = () => loadJson("avatar-map.json");
  async function loadMap() {
    try { const s = localStorage.getItem(MAP_KEY); if (s) return JSON.parse(s); } catch (e) { /* bỏ qua */ }
    return defaultMap();
  }
  function saveMap(map) { try { localStorage.setItem(MAP_KEY, JSON.stringify(map)); return true; } catch (e) { return false; } }
  const loadManifest = () => loadJson(ROOT + "manifest.json");

  const cache = new Map();
  // nạp PNG, cắt về 896x656 (Bodies rộng 927) và trả canvas
  function loadSheet(path) {
    if (cache.has(path)) return cache.get(path);
    const p = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const w = Math.min(im.width, 896), h = Math.min(im.height, 656);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(im, 0, 0, w, h, 0, 0, w, h);
        res(c);
      };
      im.onerror = () => rej(new Error("không nạp được " + path));
      im.src = ROOT + path;
    });
    cache.set(path, p);
    return p;
  }

  // Ghép sheet 96x416 (6 cột x 13 hàng khung 16x32) của MỘT lớp theo bản đồ gán
  function extractSheet(src, map) {
    const out = document.createElement("canvas"); out.width = COLS * FW; out.height = ROWS * FH;
    const g = out.getContext("2d");
    for (const key of KEYS) {
      const e = map.entries[key];
      if (!e) continue;
      const dy = xomRow(key) * FH;
      for (let f = 0; f < Math.min(e.frames, COLS); f++) {
        const sx = (e.col + f) * FW, sy = e.row * FH;
        if (sx + FW > src.width || sy + FH > src.height) continue;
        if (e.flipX) { g.save(); g.translate((f + 1) * FW, dy); g.scale(-1, 1); g.drawImage(src, sx, sy, FW, FH, 0, 0, FW, FH); g.restore(); }
        else g.drawImage(src, sx, sy, FW, FH, f * FW, dy, FW, FH);
      }
    }
    return out;
  }

  // vẽ một khung (cột f, hàng r của canvas sheet) vào ctx tại (x,y), phóng z
  function drawFrame(ctx, sheet, f, r, x, y, z, fw = FW, fh = FH) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sheet, f * fw, r * fh, fw, fh, x, y, fw * z, fh * z);
  }
  // nền caro sáng
  function checker(canvas, cell = 8) {
    const g = canvas.getContext("2d");
    for (let y = 0; y < canvas.height; y += cell) for (let x = 0; x < canvas.width; x += cell) {
      g.fillStyle = ((x / cell + y / cell) & 1) ? "#e9e9ee" : "#f7f7fa"; g.fillRect(x, y, cell, cell);
    }
  }
  const download = (canvas, name) => canvas.toBlob((b) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  window.XomAvatar = { ROOT, MAP_KEY, DIRS, DIR_VI, ANIMS, ANIM_VI, FPS, COLS, ROWS, FW, FH, XOM_ROW0, XOM_FRAMES, KEYS, xomRow, loadJson, defaultMap, loadMap, saveMap, loadManifest, loadSheet, extractSheet, drawFrame, checker, download };
})();
