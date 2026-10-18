
(() => {
  const $ = id => document.getElementById(id);
  const YJS_URL = 'https://cdn.jsdelivr.net/npm/yjs@13.6.32/+esm';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtT = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
  const addLog = (el, msg, cls, max = 120) => {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.textContent = msg;
    el.append(d);
    while (el.childNodes.length > max) el.firstChild.remove();
    el.scrollTop = el.scrollHeight;
  };
  const bindRange = (id, fmt) => { const el = $(id), out = $(id + '-v'); const f = () => { out.textContent = fmt(+el.value); }; el.addEventListener('input', f); f(); };
  const failAll = () => {
    ['a', 'b', 'c', 'd'].forEach(k => {
      const m = $(k + '-msg'), s = $(k + '-src');
      if (m) m.innerHTML = '<div class="banner err"><b>Không tải được thư viện Yjs từ CDN.</b> Demo này cần Yjs thật và cần mạng để tải <code>' + YJS_URL + '</code>. Kiểm tra kết nối rồi tải lại trang. Các phần khác của trang vẫn dùng bình thường.</div>';
      if (s) s.textContent = 'Yjs: không tải được';
    });
  };

  // Yjs: tải một lần, các demo dùng chung
  const yjsP = import(YJS_URL).then(m => m, () => null);

  /* ---------- "mạng giả" nối hai Y.Doc ---------- */
  function makePair(Y, names, getLat, log, stats) {
    const mk = name => ({ name, doc: new Y.Doc(), online: true });
    const P = [mk(names[0]), mk(names[1])];
    const other = p => (p === P[0] ? P[1] : P[0]);
    P.forEach(p => p.doc.on('update', (u, origin) => {
      if (origin === 'net') return;
      const q = other(p);
      if (!p.online) { log(`${p.name}: update ${u.length} byte (đang offline, giữ lại)`, 'dim'); return; }
      if (!q.online) { log(`${p.name}: update ${u.length} byte (${q.name} offline, chưa tới)`, 'dim'); return; }
      stats.updates++; stats.bytes += u.length;
      log(`${p.name} → ${q.name}: update ${u.length} byte`, 'ok');
      setTimeout(() => {
        if (q.online) Y.applyUpdate(q.doc, u, 'net');
        else log(`update ${p.name} → ${q.name} rơi dọc đường (${q.name} vừa offline), sẽ bù khi đồng bộ`, 'err');
      }, getLat());
    }));
    function sync() {
      const [a, b] = P;
      if (!a.online || !b.online) return;
      const svA = Y.encodeStateVector(a.doc), svB = Y.encodeStateVector(b.doc);
      log(`đồng bộ: ${a.name} gửi state vector (${svA.length} byte), ${b.name} gửi state vector (${svB.length} byte)`, 'dim');
      setTimeout(() => {
        if (!a.online || !b.online) return;
        const ab = Y.encodeStateAsUpdate(a.doc, svB), ba = Y.encodeStateAsUpdate(b.doc, svA);
        stats.bytes += ab.length + ba.length; stats.updates += 2;
        log(`${a.name} → ${b.name}: phần ${b.name} còn thiếu ${ab.length} byte; ${b.name} → ${a.name}: ${ba.length} byte`, 'ok');
        setTimeout(() => {
          if (!a.online || !b.online) return;
          Y.applyUpdate(b.doc, ab, 'net'); Y.applyUpdate(a.doc, ba, 'net');
          log('đã áp dụng cả hai bên (Y.applyUpdate)', 'ok');
        }, getLat());
      }, getLat());
    }
    function setOnline(p, v) {
      if (p.online === v) return;
      p.online = v;
      log(`${p.name}: ${v ? 'ONLINE' : 'OFFLINE'}`, v ? 'ok' : 'err');
      if (v) sync();
    }
    return { P, setOnline, sync, other };
  }

  /* ---------- gắn textarea với Y.Text ---------- */
  function bindText(Y, ta, ytext) {
    let prev = ta.value = ytext.toString();
    const onInput = () => {
      const cur = ta.value, max = Math.min(prev.length, cur.length);
      let s = 0; while (s < max && prev[s] === cur[s]) s++;
      let e = 0; while (e < max - s && prev[prev.length - 1 - e] === cur[cur.length - 1 - e]) e++;
      const del = prev.length - s - e, ins = cur.slice(s, cur.length - e);
      ytext.doc.transact(() => { if (del) ytext.delete(s, del); if (ins) ytext.insert(s, ins); }, 'local');
      prev = cur;
    };
    ta.addEventListener('input', onInput);
    const tr = (delta, idx) => {
      let i = 0, out = idx;
      for (const op of delta) {
        if (op.retain) i += op.retain;
        else if (op.insert) { if (i < idx) out += op.insert.length; }
        else if (op.delete) { if (i < idx) out -= Math.min(op.delete, idx - i); i += op.delete; }
      }
      return Math.max(0, out);
    };
    const obs = ev => {
      if (ev.transaction.origin === 'local') return;
      const s0 = ta.selectionStart, e0 = ta.selectionEnd, focus = document.activeElement === ta;
      ta.value = ytext.toString(); prev = ta.value;
      if (focus) ta.setSelectionRange(tr(ev.delta, s0), tr(ev.delta, e0));
    };
    ytext.observe(obs);
    return () => { ta.removeEventListener('input', onInput); ytext.unobserve(obs); };
  }

  /* ================= Demo A: hai ô soạn thảo ================= */
  function demoA(Y) {
    $('a-msg').innerHTML = '';
    $('a-src').textContent = 'Yjs 13.6.32 (thật)';
    const logEl = $('a-log'), ta = [$('a-tx0'), $('a-tx1')], btn = [$('a-tl'), $('a-tr')], box = [$('a-pl'), $('a-pr')];
    bindRange('a-lat', v => v + ' ms');
    let pair, stats, unbind = [], timers = [];
    const log = (m, c) => addLog(logEl, m, c);
    function refreshBtns() {
      pair.P.forEach((p, i) => {
        btn[i].textContent = p.online ? 'Online' : 'Offline';
        btn[i].classList.toggle('pri', !p.online);
        btn[i].setAttribute('aria-pressed', String(!p.online));
        box[i].classList.toggle('off', !p.online);
      });
    }
    function reset() {
      timers.forEach(clearTimeout); timers = [];
      unbind.forEach(f => f());
      logEl.textContent = '';
      stats = { updates: 0, bytes: 0 };
      pair = makePair(Y, ['Lan', 'Minh'], () => +$('a-lat').value, (m, c) => { log(m, c); setTimeout(refreshBtns, 0); }, stats);
      const [a, b] = pair.P;
      a.doc.getText('note').insert(0, 'Họp nhóm lúc');
      Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc), 'net');
      unbind = pair.P.map((p, i) => { ta[i].disabled = false; return bindText(Y, ta[i], p.doc.getText('note')); });
      log('Khởi tạo: cả hai có "Họp nhóm lúc". Hãy gõ vào hai ô.', 'dim');
      refreshBtns();
    }
    btn.forEach((b, i) => b.addEventListener('click', () => { pair.setOnline(pair.P[i], !pair.P[i].online); refreshBtns(); }));
    $('a-reset').onclick = reset;
    $('a-script').onclick = () => {
      reset();
      const [a, b] = pair.P, ta0 = a.doc.getText('note'), tb = b.doc.getText('note');
      pair.setOnline(a, false); pair.setOnline(b, false); refreshBtns();
      log('--- kịch bản: cả hai offline và cùng sửa ---', 'dim');
      timers.push(setTimeout(() => { ta0.insert(0, '[Lan] '); ta0.insert(ta0.length, ' 9h sáng'); }, 400));
      timers.push(setTimeout(() => { tb.insert(tb.length, ' 10h tối'); }, 800));
      timers.push(setTimeout(() => { log('--- cả hai online lại ---', 'dim'); pair.setOnline(a, true); pair.setOnline(b, true); refreshBtns(); }, 2200));
    };
    const tick = () => {
      if (!$('hoat-dong').classList.contains('on') || document.hidden) return;
      const [a, b] = pair.P, t0 = a.doc.getText('note').toString(), t1 = b.doc.getText('note').toString();
      $('a-k-up').textContent = stats.updates; $('a-k-by').textContent = stats.bytes;
      $('a-k-s0').textContent = Y.encodeStateAsUpdate(a.doc).length + ' byte';
      $('a-k-s1').textContent = Y.encodeStateAsUpdate(b.doc).length + ' byte';
      $('a-k-sync').textContent = t0 === t1 ? 'Giống nhau' : 'Đang khác nhau';
    };
    setInterval(tick, 400);
    reset();
  }

  /* ================= Demo B: LWW vs CRDT ================= */
  function demoB(Y) {
    $('b-msg').innerHTML = '';
    $('b-src').textContent = 'Yjs 13.6.32 (thật)';
    const base = 'Họp nhóm lúc 9h tại thư viện', logEl = $('b-log');
    const at = s => base.indexOf(s);
    const SC = {
      end: { A: { at: base.length, del: 0, ins: ' - mang laptop' }, B: { at: base.length, del: 0, ins: ' - nhớ in tài liệu' }, desc: 'cùng gõ thêm vào cuối câu' },
      diff: { A: { at: at('nhóm'), del: 0, ins: 'ôn thi ' }, B: { at: at('thư viện'), del: 8, ins: 'phòng B2' }, desc: 'sửa hai chỗ khác nhau' },
      same: { A: { at: at('9h'), del: 2, ins: '8h' }, B: { at: at('9h'), del: 2, ins: '10h' }, desc: 'cùng sửa đúng một chỗ' }
    };
    const apply = (s, o) => s.slice(0, o.at) + o.ins + s.slice(o.at + o.del);
    const describe = o => (o.del ? `thay "${base.slice(o.at, o.at + o.del)}" bằng "${o.ins}"` : `chèn "${o.ins}" tại vị trí ${o.at}`);
    const tags = (el, txt, ops) => {
      el.innerHTML = '';
      [['Lan', ops.A], ['Minh', ops.B]].forEach(([n, o]) => {
        const has = txt.includes(o.ins.trim());
        const s = document.createElement('span');
        s.className = 'pill ' + (has ? 'p-leaf' : 'p-clay');
        s.textContent = `${n}: ${has ? 'giữ được' : 'MẤT'} "${o.ins.trim()}"`;
        el.append(s);
      });
    };
    let timers = [];
    function run() {
      timers.forEach(clearTimeout); timers = [];
      const sc = SC[$('b-sc').value], last = $('b-last').value;
      logEl.textContent = ''; $('b-out').style.display = 'none';
      $('b-ops').innerHTML = `<div class="peer"><h4><span><i class="dotc" style="background:var(--clay)"></i>Lan</span></h4><div>${describe(sc.A)}</div></div><div class="peer"><h4><span><i class="dotc" style="background:var(--sky)"></i>Minh</span></h4><div>${describe(sc.B)}</div></div>`;
      addLog(logEl, `1. Cả hai mở bản gốc: "${base}"`, 'dim');
      timers.push(setTimeout(() => addLog(logEl, '2. Cả hai sửa trong lúc chưa thấy bản của nhau (kịch bản: ' + sc.desc + ')', 'dim'), 500));
      timers.push(setTimeout(() => {
        const winner = last === 'A' ? sc.A : sc.B;
        const lww = apply(base, winner);
        addLog(logEl, `3a. LWW: ${last === 'A' ? 'Lan' : 'Minh'} lưu sau nên bản của ${last === 'A' ? 'Lan' : 'Minh'} ghi đè toàn bộ`, 'err');
        // CRDT thật
        const dA = new Y.Doc(), dB = new Y.Doc();
        dA.getText('t').insert(0, base);
        Y.applyUpdate(dB, Y.encodeStateAsUpdate(dA));
        const doOp = (d, o) => d.transact(() => { const t = d.getText('t'); if (o.del) t.delete(o.at, o.del); if (o.ins) t.insert(o.at, o.ins); });
        doOp(dA, sc.A); doOp(dB, sc.B);
        const uA = Y.encodeStateAsUpdate(dA, Y.encodeStateVector(dB)), uB = Y.encodeStateAsUpdate(dB, Y.encodeStateVector(dA));
        Y.applyUpdate(dB, uA); Y.applyUpdate(dA, uB);
        const c1 = dA.getText('t').toString(), c2 = dB.getText('t').toString();
        addLog(logEl, `3b. CRDT: trao đổi update (${uA.length} + ${uB.length} byte), hai máy ${c1 === c2 ? 'ra cùng một văn bản' : 'KHÁC NHAU (không mong đợi)'}`, c1 === c2 ? 'ok' : 'err');
        $('b-out').style.display = '';
        $('b-lww-t').textContent = lww; $('b-crdt-t').textContent = c1;
        tags($('b-lww-g'), lww, sc); tags($('b-crdt-g'), c1, sc);
        $('b-lww').className = 'res bad'; $('b-crdt').className = 'res good';
      }, 1100));
    }
    $('b-run').onclick = run;
    $('b-sc').addEventListener('change', run);
    $('b-last').addEventListener('change', run);
    run();
  }

  /* ================= Demo C: awareness ================= */
  function demoC(Y) {
    $('c-msg').innerHTML = '';
    $('c-src').textContent = 'Yjs 13.6.32 (thật) · awareness tự viết';
    bindRange('c-lat', v => v + ' ms');
    const logEl = $('c-log'), log = (m, c) => addLog(logEl, m, c, 60);
    const stats = { updates: 0, bytes: 0 };
    const lat = () => +$('c-lat').value;
    const pair = makePair(Y, ['Lan', 'Minh'], lat, (m, c) => { if (/ONLINE|OFFLINE|đồng bộ|áp dụng|rơi/.test(m)) log(m, c); }, stats);
    const colors = ['var(--clay)', 'var(--sky)'], names = ['Lan', 'Minh'];
    const board = [$('c-b0'), $('c-b1')];
    const dots = pair.P.map(p => p.doc.getArray('dots'));
    const view = [{ own: null }, { own: null }];
    const remote = [null, null]; // remote[i]: con trỏ của người kia đang thấy ở máy i: {x,y,seen}
    const cursors = board.map((b, i) => {
      const mk = (cls, who, ci) => {
        const d = document.createElement('div'); d.className = 'cur ' + cls;
        d.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 2 L2 16 L6 12 L9.5 18 L12 16.8 L8.8 11 L14 11 Z" fill="${colors[ci]}" stroke="var(--bg)" stroke-width="1.2"/></svg><span style="background:${colors[ci]}">${who}</span>`;
        b.append(d); return d;
      };
      return { own: mk('own', names[i], i), rem: mk('rem', names[1 - i], 1 - i) };
    });
    const dotEls = [[], []];
    const sendAw = (i, pos) => {
      const from = pair.P[i], to = 1 - i;
      if (!from.online || !pair.P[to].online) return;
      const clock = ++sendAw.n;
      setTimeout(() => { if (!pair.P[to].online) return; remote[to] = pos ? { x: pos.x, y: pos.y, seen: performance.now(), clock } : null; }, lat());
    };
    sendAw.n = 0;
    const rel = (e, b) => { const r = b.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) }; };
    let lastSend = [0, 0], inPane = [false, false];
    board.forEach((b, i) => {
      b.addEventListener('pointermove', e => {
        inPane[i] = true; view[i].own = rel(e, b);
        const now = performance.now();
        if (now - lastSend[i] > 33) { lastSend[i] = now; sendAw(i, view[i].own); }
      });
      b.addEventListener('pointerleave', () => { inPane[i] = false; view[i].own = null; sendAw(i, null); });
      b.addEventListener('pointerdown', e => {
        const p = rel(e, b);
        pair.P[i].doc.getArray('dots').push([{ x: p.x, y: p.y, c: i }]);
      });
    });
    // bot cho Minh
    setInterval(() => {
      if (document.hidden || !$('thu-tay').classList.contains('on')) return;
      if ($('c-bot').checked && !inPane[1] && !botOff) {
        const t = performance.now() / 1000;
        view[1].own = { x: .5 + .38 * Math.sin(t * .9), y: .5 + .36 * Math.sin(t * 1.3 + 1) };
        sendAw(1, view[1].own);
      } else if (!inPane[1]) view[1].own = null;
    }, 50);
    // nhắc lại mỗi 15 giây như y-protocols (người online không bị coi là đã thoát)
    setInterval(() => { for (const i of [0, 1]) if (view[i].own) sendAw(i, view[i].own); }, 15000);
    let botOff = false, abruptAt = 0;
    const refreshBtns = () => {
      const m = pair.P[1];
      $('c-back').disabled = m.online;
      $('c-grace').disabled = !m.online; $('c-abrupt').disabled = !m.online;
      board[1].classList.toggle('off', !m.online);
    };
    $('c-grace').onclick = () => {
      sendAw(1, null); botOff = true;
      log('Minh đóng tab: provider gửi "trạng thái awareness = null" trước khi ngắt', 'dim');
      setTimeout(() => pair.setOnline(pair.P[1], false), 0);
      abruptAt = 0; refreshBtns();
    };
    $('c-abrupt').onclick = () => {
      botOff = true; abruptAt = performance.now();
      log('Minh mất mạng đột ngột: không kịp gửi lời tạm biệt. Máy Lan sẽ chờ 30 giây.', 'err');
      pair.setOnline(pair.P[1], false); refreshBtns();
    };
    $('c-back').onclick = () => { botOff = false; abruptAt = 0; pair.setOnline(pair.P[1], true); refreshBtns(); };
    $('c-clear').onclick = () => { pair.P.forEach(p => { const a = p.doc.getArray('dots'); if (a.length) a.delete(0, a.length); }); };
    function render() {
      const now = performance.now();
      for (let i = 0; i < 2; i++) {
        const w = board[i].clientWidth, h = board[i].clientHeight;
        const set = (el, p, stale) => {
          if (!p) { el.style.display = 'none'; return; }
          el.style.display = 'block'; el.style.transform = `translate(${p.x * w}px,${p.y * h}px)`; el.classList.toggle('stale', !!stale);
        };
        set(cursors[i].own, view[i].own, false);
        let r = remote[i], stale = false;
        if (r) {
          const age = now - r.seen;
          if (!pair.P[1 - i].online && age > 30000) { remote[i] = null; r = null; log(`máy ${names[i]}: hết 30 giây không nghe tin từ ${names[1 - i]}, xoá con trỏ`, 'dim'); }
          else stale = !pair.P[1 - i].online || age > 16000;
        }
        set(cursors[i].rem, r, stale);
        // chấm (tài liệu thật)
        const arr = dots[i].toArray();
        while (dotEls[i].length < arr.length) { const d = document.createElement('i'); d.className = 'dotm'; board[i].append(d); dotEls[i].push(d); }
        while (dotEls[i].length > arr.length) dotEls[i].pop().remove();
        arr.forEach((d, k) => { const el = dotEls[i][k]; el.style.left = d.x * 100 + '%'; el.style.top = d.y * 100 + '%'; el.style.background = colors[d.c]; });
      }
      const st = $('c-status');
      if (!pair.P[1].online && abruptAt) {
        const left = Math.max(0, 30 - (now - abruptAt) / 1000);
        st.textContent = left > 0 ? `Máy Lan vẫn giữ con trỏ Minh (mờ), còn ${left.toFixed(0)} giây nữa mới xoá.` : 'Đã xoá con trỏ Minh ở máy Lan.';
      } else if (!pair.P[1].online) st.textContent = 'Minh offline. Chấm thả ở bảng Minh chỉ có ở máy Minh cho tới khi quay lại.';
      else st.textContent = `Chấm ở máy Lan: ${dots[0].length} · máy Minh: ${dots[1].length}`;
    }
    const loop = () => {
      if ($('thu-tay').classList.contains('on') && !document.hidden) render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    refreshBtns();
    log('Rê chuột trên bảng của Lan. Bấm để thả chấm.', 'dim');
  }

  /* ================= Demo D: tài liệu phình ================= */
  function demoD(Y) {
    $('d-msg').innerHTML = '';
    $('d-src').textContent = 'Yjs 13.6.32 (thật)';
    bindRange('d-n', v => String(v));
    $('d-run').onclick = () => {
      const n = +$('d-n').value, rand = $('d-pos').value === 'rand', gc = $('d-gc').checked;
      const d = new Y.Doc({ gc }), t = d.getText('t');
      const rows = [];
      rows.push(['Ban đầu (rỗng)', 0, Y.encodeStateAsUpdate(d).length]);
      for (let i = 0; i < n; i++) t.insert(rand ? Math.floor(Math.random() * (t.length + 1)) : t.length, String.fromCharCode(97 + (i % 26)));
      rows.push([`Sau khi gõ ${n} ký tự (từng ký tự một)`, t.length, Y.encodeStateAsUpdate(d).length]);
      while (t.length > 0) t.delete(rand ? Math.floor(Math.random() * t.length) : t.length - 1, 1);
      rows.push(['Sau khi xoá hết từng ký tự', t.length, Y.encodeStateAsUpdate(d).length]);
      $('d-rows').innerHTML = rows.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td></tr>`).join('');
    };
  }

  yjsP.then(Y => {
    if (!Y) { failAll(); return; }
    try { demoA(Y); demoB(Y); demoC(Y); demoD(Y); }
    catch (e) { console.error(e); failAll(); }
  });
})();
