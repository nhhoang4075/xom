
(() => {
  const $ = id => document.getElementById(id);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const addLog = (el, msg, cls, max = 80) => {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = msg;
    el.append(d);
    while (el.childNodes.length > max) el.firstChild.remove();
    el.scrollTop = el.scrollHeight;
  };
  const fit = cv => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.max(200, Math.round(cv.clientWidth * dpr));
    const h = Math.round(w * (cv.classList.contains('b') ? 2 / 3 : 1 / 2));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  };
  const bindRange = (id, fmt) => { const el = $(id), out = $(id + '-v'); const f = () => { out.textContent = fmt(+el.value); }; el.addEventListener('input', f); f(); };

  /* ================= Demo A: prediction + nội suy ================= */
  function demoA() {
    const cv = $('a-cv'), ctx = cv.getContext('2d'), logEl = $('a-log');
    const W = 20, H = 10, SPEED = 4, STEP = 50;
    const WALL = { x: 11, y: 3, w: 2, h: 4 };
    const ui = { lat: $('a-lat'), loss: $('a-loss'), tick: $('a-tick'), mode: $('a-mode'), interp: $('a-interp'), pred: $('a-pred'), wall: $('a-wall'), auto: $('a-auto') };
    bindRange('a-lat', v => v + ' ms'); bindRange('a-loss', v => v + ' %'); bindRange('a-tick', v => v + '/s'); bindRange('a-interp', v => v + ' ms');
    let st, running = !reduce, last = 0, raf = 0, kpiT = 0;
    const keys = {};

    function inWall(x, y) { return x > WALL.x && x < WALL.x + WALL.w && y > WALL.y && y < WALL.y + WALL.h; }
    function move(p, ix, iy, server) {
      const n = ix && iy ? Math.SQRT1_2 : 1, d = SPEED * STEP / 1000 * n;
      let nx = clamp(p.x + ix * d, 0.5, W - 0.5), ny = clamp(p.y + iy * d, 0.5, H - 0.5);
      if (server && ui.wall.checked) { if (inWall(nx, p.y)) nx = p.x; if (inWall(nx, ny)) ny = p.y; }
      return { x: nx, y: ny };
    }
    const lanPos = t => ({ x: 14 + 4.2 * Math.cos(t / 1800), y: 5 + 3.2 * Math.sin(t / 1200) });
    function reset() {
      const now = 0;
      st = { now, acc: 0, seq: 0, pending: [], net: [], buf: [], lastMsg: null, recvAt: 0,
        me: { x: 3, y: 5 }, prev: { x: 3, y: 5 }, known: { x: 3, y: 5 },
        srv: { x: 3, y: 5, lastSeq: 0, inbox: [], next: 0 },
        lan: lanPos(0), lanShow: lanPos(0), rec: 0, lost: 0, dry: 0, err: 0, lastRecLog: -1e9 };
      logEl.textContent = '';
      addLog(logEl, 'Bắt đầu. Bấm vào khung rồi dùng phím mũi tên hoặc WASD, hoặc tick "Tự đi qua lại".', 'dim');
    }
    function send(to, msg) {
      if (Math.random() * 100 < +ui.loss.value) { st.lost++; return; }
      st.net.push({ at: st.now + +ui.lat.value, to, msg });
    }
    function dir() {
      if (ui.auto.checked) return { ix: (Math.floor(st.now / 2200) % 2) ? -1 : 1, iy: 0 };
      return { ix: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), iy: (keys.down ? 1 : 0) - (keys.up ? 1 : 0) };
    }
    function clientStep() {
      st.prev = { ...st.me };
      const { ix, iy } = dir();
      if (!ix && !iy) return;
      const m = { seq: ++st.seq, ix, iy };
      st.pending.push({ ...m, at: st.now });
      send('srv', m);
      if (ui.pred.checked) st.me = move(st.me, ix, iy, false);
    }
    function serverTick() {
      const s = st.srv;
      for (const m of s.inbox) { const p = move(s, m.ix, m.iy, true); s.x = p.x; s.y = p.y; s.lastSeq = m.seq; }
      s.inbox.length = 0;
      st.lan = lanPos(st.now);
      send('cli', { t: st.now, lastSeq: s.lastSeq, x: s.x, y: s.y, lan: { ...st.lan } });
    }
    function clientReceive(msg) {
      st.lastMsg = msg; st.recvAt = st.now;
      st.buf.push({ t: msg.t, x: msg.lan.x, y: msg.lan.y });
      if (st.buf.length > 80) st.buf.shift();
      st.known = { x: msg.x, y: msg.y };
      st.pending = st.pending.filter(p => p.seq > msg.lastSeq && st.now - p.at < 1000);
      if (!ui.pred.checked) { st.me = { x: msg.x, y: msg.y }; st.prev = { ...st.me }; return; }
      let pos = { x: msg.x, y: msg.y };
      for (const p of st.pending) pos = move(pos, p.ix, p.iy, false);
      const e = Math.hypot(pos.x - st.me.x, pos.y - st.me.y);
      if (e > 0.02) {
        st.rec++;
        if (st.now - st.lastRecLog > 400) { addLog(logEl, `t=${(st.now / 1000).toFixed(1)}s  server sửa vị trí: lệch ${e.toFixed(2)} ô (seq ≤ ${msg.lastSeq} đã xác nhận, chạy lại ${st.pending.length} input)`, 'err'); st.lastRecLog = st.now; }
        st.me = pos; st.prev = { ...pos };
      }
    }
    function lanDisplay() {
      if (!st.lastMsg) return st.lanShow;
      if (ui.mode.value === 'direct') return { x: st.lastMsg.lan.x, y: st.lastMsg.lan.y };
      const serverNow = st.lastMsg.t + (st.now - st.recvAt);
      const rt = serverNow - +ui.interp.value, b = st.buf;
      if (b.length < 2 || rt <= b[0].t) return { x: b[0].x, y: b[0].y };
      const lastB = b[b.length - 1];
      if (rt >= lastB.t) { st.dryNow = true; return { x: lastB.x, y: lastB.y }; }
      for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= rt) {
        const a = b[i - 1], c = b[i], k = (rt - a.t) / (c.t - a.t || 1);
        return { x: a.x + (c.x - a.x) * k, y: a.y + (c.y - a.y) * k };
      }
      return { x: b[0].x, y: b[0].y };
    }
    function update(dt) {
      st.now += dt;
      st.acc += dt;
      while (st.acc >= STEP) { st.acc -= STEP; clientStep(); }
      const keep = [];
      for (const e of st.net) {
        if (e.at > st.now) { keep.push(e); continue; }
        if (e.to === 'srv') st.srv.inbox.push(e.msg); else clientReceive(e.msg);
      }
      st.net = keep;
      const iv = 1000 / +ui.tick.value;
      while (st.now >= st.srv.next) { st.srv.next += iv; serverTick(); if (st.srv.next < st.now - 500) st.srv.next = st.now; }
      st.dryNow = false;
      st.lanShow = lanDisplay();
      if (st.dryNow && ui.mode.value === 'interp') st.dry++;
      const shown = shownMe();
      st.err = Math.hypot(shown.x - st.srv.x, shown.y - st.srv.y);
    }
    function shownMe() {
      if (!ui.pred.checked) return st.me;
      const k = st.acc / STEP;
      return { x: st.prev.x + (st.me.x - st.prev.x) * k, y: st.prev.y + (st.me.y - st.prev.y) * k };
    }
    function draw() {
      fit(cv);
      const s = cv.width / W;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = css('--floor'); ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.strokeStyle = css('--line2'); ctx.lineWidth = 1; ctx.globalAlpha = .5;
      for (let i = 1; i < W; i++) { ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, H * s); ctx.stroke(); }
      for (let j = 1; j < H; j++) { ctx.beginPath(); ctx.moveTo(0, j * s); ctx.lineTo(W * s, j * s); ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (ui.wall.checked) {
        ctx.fillStyle = css('--clay-soft'); ctx.strokeStyle = css('--clay'); ctx.setLineDash([6, 4]); ctx.lineWidth = 2;
        ctx.fillRect(WALL.x * s, WALL.y * s, WALL.w * s, WALL.h * s); ctx.strokeRect(WALL.x * s, WALL.y * s, WALL.w * s, WALL.h * s); ctx.setLineDash([]);
        ctx.fillStyle = css('--ink2'); ctx.font = `600 ${Math.max(10, s * .32)}px "Be Vietnam Pro",sans-serif`; ctx.textAlign = 'center';
        ctx.fillText('chỉ server biết', (WALL.x + WALL.w / 2) * s, (WALL.y + WALL.h / 2) * s);
      }
      const r = s * .42;
      const dot = (p, color, hollow, label) => {
        ctx.beginPath(); ctx.arc(p.x * s, p.y * s, r, 0, 7);
        if (hollow) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]); }
        else { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = css('--ink'); ctx.lineWidth = 1.5; ctx.stroke(); }
        if (label) { ctx.fillStyle = css('--ink'); ctx.font = `700 ${Math.max(10, s * .3)}px "Be Vietnam Pro",sans-serif`; ctx.textAlign = 'center'; ctx.fillText(label, p.x * s, p.y * s - r - 5); }
      };
      dot(st.lan, css('--sky'), true);
      dot(st.srv, css('--clay'), true);
      dot(st.lanShow, css('--sky'), false, 'Lan');
      dot(shownMe(), css('--clay'), false, 'Bạn');
    }
    function kpi() {
      $('a-k-rtt').textContent = (2 * +ui.lat.value) + ' ms';
      $('a-k-err').textContent = st.err.toFixed(2).replace('.', ',') + ' ô';
      $('a-k-rec').textContent = st.rec;
      $('a-k-lost').textContent = st.lost;
      $('a-k-dry').textContent = st.dry;
    }
    function frame(ts) {
      raf = 0;
      if (!document.body.contains(cv)) return;
      const tabOn = $('hoat-dong').classList.contains('on');
      if (!tabOn || document.hidden) { last = 0; return; }
      const dt = last ? Math.min(100, ts - last) : 16;
      last = ts;
      if (running) update(dt);
      draw();
      kpiT += dt; if (kpiT > 200) { kpiT = 0; kpi(); }
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }

    const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    cv.addEventListener('keydown', e => { const k = map[e.key]; if (!k || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); keys[k] = true; });
    cv.addEventListener('keyup', e => { const k = map[e.key]; if (!k) return; e.preventDefault(); e.stopPropagation(); keys[k] = false; });
    cv.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
    cv.addEventListener('pointerdown', () => cv.focus());
    $('a-dpad').querySelectorAll('button').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', e => { e.preventDefault(); keys[k] = true; });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { keys[k] = false; }));
    });
    $('a-pause').onclick = () => { running = !running; $('a-pause').textContent = running ? 'Tạm dừng' : 'Chạy tiếp'; kick(); };
    $('a-reset').onclick = () => { reset(); };
    ui.pred.addEventListener('change', () => { st.me = { ...st.srv }; st.prev = { ...st.srv }; st.pending = []; addLog(logEl, ui.pred.checked ? 'Bật prediction.' : 'Tắt prediction: avatar chỉ đi theo tin server báo.', 'dim'); });
    ui.wall.addEventListener('change', () => addLog(logEl, ui.wall.checked ? 'Tường ẩn: client không biết, server chặn.' : 'Tắt tường ẩn.', 'dim'));
    if (reduce) { $('a-pause').textContent = 'Chạy'; }
    reset();
    window.addEventListener('resize', () => { if (!running) draw(); });
    Xom.onTab('hoat-dong', () => { kick(); if (!running) draw(); });
  }

  /* ================= Demo B: interest grid ================= */
  function demoB() {
    const cv = $('b-cv'), ctx = cv.getContext('2d');
    const MW = 96, MH = 64, CELL = 16, CX = MW / CELL, CY = MH / CELL;
    const nEl = $('b-n'), on = $('b-on');
    bindRange('b-n', v => String(v));
    let ppl = [], running = !reduce, last = 0, raf = 0, drag = false;
    function make() {
      const n = +nEl.value; const old = ppl.slice(0, n);
      while (old.length < n) {
        const a = Math.random() * 6.28, sp = .5 + Math.random() * 2;
        old.push({ x: 2 + Math.random() * (MW - 4), y: 2 + Math.random() * (MH - 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
      }
      ppl = old;
      if (!ppl[0].me) { ppl[0].me = true; ppl[0].x = 40; ppl[0].y = 28; ppl[0].vx = ppl[0].vy = 0; }
    }
    function shuffle() { ppl.forEach((p, i) => { if (i) { p.x = 2 + Math.random() * (MW - 4); p.y = 2 + Math.random() * (MH - 4); } }); }
    const cellOf = p => [Math.min(CX - 1, Math.floor(p.x / CELL)), Math.min(CY - 1, Math.floor(p.y / CELL))];
    function stats() {
      const n = ppl.length, cnt = Array.from({ length: CY }, () => new Array(CX).fill(0));
      ppl.forEach(p => { const [cx, cy] = cellOf(p); cnt[cy][cx]++; });
      const near = (cx, cy) => { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < CX && y < CY) s += cnt[y][x]; } return s; };
      let total = 0, me = 0;
      ppl.forEach((p, i) => { const [cx, cy] = cellOf(p); const v = near(cx, cy) - 1; total += v; if (i === 0) me = v; });
      return { n, me, total };
    }
    function draw() {
      fit(cv);
      const s = cv.width / MW, [mcx, mcy] = cellOf(ppl[0]), useCells = on.checked;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = css('--floor'); ctx.fillRect(0, 0, cv.width, cv.height);
      if (useCells) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = mcx + dx, y = mcy + dy; if (x < 0 || y < 0 || x >= CX || y >= CY) continue;
          ctx.fillStyle = css('--leaf-soft'); ctx.globalAlpha = (dx || dy) ? .8 : 1;
          ctx.fillRect(x * CELL * s, y * CELL * s, CELL * s, CELL * s);
        }
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = css('--line2'); ctx.lineWidth = 1.5;
      for (let i = 0; i <= CX; i++) { ctx.beginPath(); ctx.moveTo(i * CELL * s, 0); ctx.lineTo(i * CELL * s, MH * s); ctx.stroke(); }
      for (let j = 0; j <= CY; j++) { ctx.beginPath(); ctx.moveTo(0, j * CELL * s); ctx.lineTo(MW * s, j * CELL * s); ctx.stroke(); }
      ctx.fillStyle = css('--ink3'); ctx.font = `600 ${Math.max(9, s * 1.1)}px "JetBrains Mono",monospace`; ctx.textAlign = 'left';
      for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) ctx.fillText(`${i},${j}`, i * CELL * s + 5, j * CELL * s + s * 1.4);
      ppl.forEach((p, i) => {
        const [cx, cy] = cellOf(p);
        const got = !useCells || (Math.abs(cx - mcx) <= 1 && Math.abs(cy - mcy) <= 1);
        ctx.beginPath(); ctx.arc(p.x * s, p.y * s, i === 0 ? s * 1.3 : s * .8, 0, 7);
        ctx.fillStyle = i === 0 ? css('--clay') : got ? css('--leaf') : css('--ink3');
        ctx.globalAlpha = i === 0 || got ? 1 : .55; ctx.fill(); ctx.globalAlpha = 1;
        if (i === 0) { ctx.strokeStyle = css('--ink'); ctx.lineWidth = 2; ctx.stroke(); }
      });
      const t = stats(), all = t.n - 1, allTot = t.n * (t.n - 1);
      const me = useCells ? t.me : all, tot = useCells ? t.total : allTot;
      $('b-k-me').textContent = me; $('b-k-all').textContent = all;
      $('b-k-tot').textContent = tot; $('b-k-totall').textContent = allTot;
      $('b-k-pct').textContent = Math.round((1 - tot / allTot) * 100) + '%';
      $('b-note').textContent = `Mỗi "tin" ở đây là một bản báo vị trí của một người gửi cho một người nhận trong một tick. Ở 15 tick/giây, bạn nhận khoảng ${me * 15} bản báo/giây${useCells ? '' : ' (không chia ô)'}. Người đứng ô (${mcx},${mcy}) có tối đa 9 ô quanh mình; ở góc bản đồ chỉ có 4.`;
    }
    function frame(ts) {
      raf = 0;
      if (!$('hoat-dong').classList.contains('on') || document.hidden) { last = 0; return; }
      const dt = last ? Math.min(.1, (ts - last) / 1000) : .016; last = ts;
      if (running) ppl.forEach((p, i) => { if (!i) return; p.x += p.vx * dt; p.y += p.vy * dt; if (p.x < 1 || p.x > MW - 1) p.vx *= -1; if (p.y < 1 || p.y > MH - 1) p.vy *= -1; p.x = clamp(p.x, 1, MW - 1); p.y = clamp(p.y, 1, MH - 1); });
      draw();
      raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
    const place = e => { const r = cv.getBoundingClientRect(); ppl[0].x = clamp((e.clientX - r.left) / r.width * MW, 1, MW - 1); ppl[0].y = clamp((e.clientY - r.top) / r.height * MH, 1, MH - 1); };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); cv.focus(); drag = true; place(e); });
    cv.addEventListener('pointermove', e => { if (drag) place(e); });
    ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { drag = false; }));
    cv.addEventListener('keydown', e => {
      const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!m || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      ppl[0].x = clamp(ppl[0].x + m[0] * 2, 1, MW - 1); ppl[0].y = clamp(ppl[0].y + m[1] * 2, 1, MH - 1);
    });
    nEl.addEventListener('input', make);
    $('b-shuffle').onclick = shuffle;
    on.addEventListener('change', () => {});
    make();
    Xom.onTab('hoat-dong', () => { kick(); });
  }

  /* ================= Demo C: JSON vs MessagePack ================= */
  function demoC() {
    const enc = new TextEncoder();
    let lib = null, rng;
    const seed = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    let seedN = 7;
    // Bộ mã hoá MessagePack ĐƠN GIẢN HOÁ: số nguyên đến 32 bit, số thực 64 bit, chuỗi, mảng, object, null, bool.
    function miniEncode(v) {
      const out = [];
      (function w(v) {
        if (v === null || v === undefined) { out.push(0xc0); return; }
        if (v === true) { out.push(0xc3); return; }
        if (v === false) { out.push(0xc2); return; }
        if (typeof v === 'number') {
          if (Number.isInteger(v)) {
            if (v >= 0) {
              if (v < 128) out.push(v);
              else if (v < 256) out.push(0xcc, v);
              else if (v < 65536) out.push(0xcd, v >> 8, v & 255);
              else out.push(0xce, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
            } else if (v >= -32) out.push(v & 255);
            else if (v >= -128) out.push(0xd0, v & 255);
            else if (v >= -32768) out.push(0xd1, (v >> 8) & 255, v & 255);
            else out.push(0xd2, (v >> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255);
          } else { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); out.push(0xcb, ...b); }
          return;
        }
        if (typeof v === 'string') {
          const b = enc.encode(v), n = b.length;
          if (n < 32) out.push(0xa0 | n); else if (n < 256) out.push(0xd9, n); else out.push(0xda, n >> 8, n & 255);
          for (const x of b) out.push(x);
          return;
        }
        if (Array.isArray(v)) { const n = v.length; if (n < 16) out.push(0x90 | n); else out.push(0xdc, n >> 8, n & 255); v.forEach(w); return; }
        const ks = Object.keys(v), n = ks.length;
        if (n < 16) out.push(0x80 | n); else out.push(0xde, n >> 8, n & 255);
        for (const k of ks) { w(k); w(v[k]); }
      })(v);
      return Uint8Array.from(out);
    }
    const uuid = () => { const h = () => Math.floor(rng() * 16).toString(16); let s = ''; for (let i = 0; i < 36; i++) s += (i === 8 || i === 13 || i === 18 || i === 23) ? '-' : (i === 14 ? '4' : h()); return s; };
    function payload() {
      rng = seed(seedN);
      const n = +$('c-n').value, coord = $('c-coord').value, idm = $('c-id').value, shape = $('c-shape').value;
      const players = [];
      for (let i = 0; i < n; i++) {
        let x = rng() * 96, y = rng() * 64;
        if (coord === 'round2') { x = Math.round(x * 100) / 100; y = Math.round(y * 100) / 100; }
        if (coord === 'int') { x = Math.round(x * 16); y = Math.round(y * 16); }
        const id = idm === 'uuid' ? uuid() : i + 1, d = Math.floor(rng() * 4);
        players.push(shape === 'obj' ? { id, x, y, d } : [id, x, y, d]);
      }
      return { t: 'avatars:delta', tick: 48213, players };
    }
    const bar = (label, bytes, max, cls) => `<div><div style="display:flex;justify-content:space-between;font-size:13px"><span>${label}</span><b class="mono" style="font-family:'JetBrains Mono',monospace">${bytes} byte</b></div><div class="bar ${cls}" style="width:${Math.max(1, bytes / max * 100)}%"></div></div>`;
    function render() {
      const p = payload(), json = JSON.stringify(p), jb = enc.encode(json).length;
      const mini = miniEncode(p), mpLib = lib ? lib.encode(p) : null, mp = mpLib || mini;
      $('c-bars').innerHTML = bar('JSON (UTF-8)', jb, jb, 'cl') + bar(mpLib ? 'MessagePack (@msgpack/msgpack 3.1.3)' : 'MessagePack (mini encoder tự viết)', mp.length, jb, 'lf');
      $('c-k-pct').textContent = Math.round((1 - mp.length / jb) * 100) + '%';
      const bw = mp.length * 15;
      $('c-k-bw').textContent = bw >= 1024 ? (bw / 1024).toFixed(1).replace('.', ',') + ' KB/s (JSON: ' + (jb * 15 / 1024).toFixed(1).replace('.', ',') + ')' : bw + ' B/s (JSON: ' + jb * 15 + ')';
      $('c-hex').textContent = [...mp.slice(0, 64)].map(b => b.toString(16).padStart(2, '0')).join(' ') + (mp.length > 64 ? ' …' : '');
      $('c-json').textContent = json.length > 700 ? json.slice(0, 700) + ' …' : json;
      if (mpLib) {
        const same = mpLib.length === mini.length && mpLib.every((b, i) => b === mini[i]);
        $('c-src').textContent = 'thư viện thật 3.1.3 · mini encoder ' + (same ? 'khớp từng byte' : 'khác (' + mini.length + ' byte)');
      }
    }
    ['c-n', 'c-coord', 'c-id', 'c-shape'].forEach(id => $(id).addEventListener('input', render));
    bindRange('c-n', v => String(v));
    $('c-reroll').onclick = () => { seedN = Math.floor(Math.random() * 1e6); render(); };
    $('c-src').textContent = 'đang tải @msgpack/msgpack…';
    render();
    import('https://cdn.jsdelivr.net/npm/@msgpack/msgpack@3.1.3/+esm')
      .then(m => { lib = m; render(); })
      .catch(() => { $('c-src').textContent = 'không tải được thư viện, đang dùng mini encoder (đơn giản hoá)'; Xom.toast('Không tải được @msgpack/msgpack từ CDN, dùng bộ mã hoá mini'); });
  }

  /* ================= Demo D: backoff ================= */
  function demoD() {
    const baseEl = $('d-base'), capEl = $('d-cap'), jitEl = $('d-jit'), spEl = $('d-speed');
    bindRange('d-base', v => v + ' ms'); bindRange('d-cap', v => v + ' s');
    const logEl = $('d-log'), tl = $('d-tl'), stEl = $('d-state');
    let vt = 0, netUp = true, connected = true, attempt = 0, nextAt = 0, timer = 0, tries = [];
    const fmt = t => (t / 1000).toFixed(1).replace('.', ',') + ' s';
    function setState(txt, cls) { stEl.textContent = txt; stEl.className = 'pill ' + (cls || ''); }
    function delayFor(k) {
      const ceil = Math.min(+capEl.value * 1000, +baseEl.value * 2 ** k);
      return jitEl.value === 'full' ? Math.random() * ceil : ceil;
    }
    function schedule() {
      const d = delayFor(attempt), ceil = Math.min(+capEl.value * 1000, +baseEl.value * 2 ** attempt);
      nextAt = vt + d;
      addLog(logEl, `t=${fmt(vt)}  lần thử ${attempt + 1} sẽ chạy sau ${Math.round(d)} ms (trần ${Math.round(ceil)} ms${jitEl.value === 'full' ? ', chọn ngẫu nhiên' : ', không jitter'})`, 'dim');
      attempt++;
    }
    function tick() {
      vt += 50 * +spEl.value;
      if (!connected && vt >= nextAt) {
        if (netUp) {
          connected = true; attempt = 0;
          tries.push({ ok: true, t: vt }); drawTl();
          addLog(logEl, `t=${fmt(vt)}  nối lại thành công. Gửi space:join {lastSeq}, nhận space:snapshot. Đặt lại bộ đếm.`, 'ok');
          setState('Đã kết nối', 'p-leaf'); $('d-back').disabled = true; $('d-drop').disabled = false;
        } else {
          tries.push({ ok: false, t: vt }); drawTl();
          addLog(logEl, `t=${fmt(vt)}  thử nối: thất bại (chưa có mạng)`, 'err');
          schedule();
        }
      }
    }
    function drawTl() { tl.innerHTML = tries.map((x, i) => `<span class="${x.ok ? 'ok' : 'no'}">#${i + 1} ${fmt(x.t)} ${x.ok ? '✓' : '✗'}</span>`).join(''); }
    function reset() {
      vt = 0; netUp = true; connected = true; attempt = 0; tries = []; tl.innerHTML = ''; logEl.textContent = '';
      setState('Đã kết nối', 'p-leaf'); $('d-drop').disabled = false; $('d-back').disabled = true;
      addLog(logEl, 'Bấm "Rớt mạng" để bắt đầu.', 'dim');
    }
    $('d-drop').onclick = () => {
      netUp = false; connected = false; attempt = 0; tries = []; drawTl(); vt = 0;
      addLog(logEl, `t=${fmt(vt)}  mất kết nối (onclose, mã 1006). Bắt đầu nối lại.`, 'err');
      setState('Đang nối lại…', 'p-clay'); $('d-drop').disabled = true; $('d-back').disabled = false;
      schedule();
    };
    $('d-back').onclick = () => { netUp = true; addLog(logEl, `t=${fmt(vt)}  mạng đã hồi phục (client chưa biết, chờ lần thử kế tiếp)`, 'ok'); $('d-back').disabled = true; };
    $('d-reset').onclick = reset;
    timer = setInterval(() => { if (document.hidden || !$('thu-tay').classList.contains('on')) return; tick(); }, 50);

    // 200 client
    function storm(mode) {
      const buckets = new Array(30).fill(0), down = 6000, base = +baseEl.value, cap = +capEl.value * 1000;
      for (let c = 0; c < 200; c++) {
        let t = 0, k = 0;
        for (let guard = 0; guard < 60; guard++) {
          const ceil = Math.min(cap, base * 2 ** k++);
          t += mode === 'full' ? Math.random() * ceil : ceil;
          if (t >= 30000) break;
          buckets[Math.floor(t / 1000)]++;
          if (t >= down) break;
        }
      }
      return buckets;
    }
    const hist = (el, b, max) => { el.innerHTML = b.map((v, i) => `<i style="height:${Math.max(2, v / max * 100)}%" title="giây ${i}: ${v} lần thử"></i>`).join(''); };
    $('d-storm').onclick = () => {
      const a = storm('none'), b = storm('full'), max = Math.max(1, ...a, ...b);
      hist($('d-h-none'), a, max); hist($('d-h-full'), b, max);
      $('d-storm-sum').textContent = `Đỉnh trong một giây: ${Math.max(...a)} lần thử (không jitter) và ${Math.max(...b)} lần (full jitter). Cùng thang đo.`;
    };
    reset();
  }

  demoA(); demoB(); demoC(); demoD();
})();
