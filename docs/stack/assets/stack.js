/* Xóm · Học stack — khung trang dùng chung.
   Mỗi doc chỉ cần: <body data-doc="bun">, các <section class="tab" id="..." data-title="..."> và <h2 id="..."> bên trong.
   File này tự dựng: thanh tab, cột trái (danh sách mọi doc), cột phải (mục lục tab hiện tại), nút đổi theme,
   nút copy cho code, tô màu code (nếu có highlight.js), quiz, phân trang, phím ← →.
   Demo riêng của từng doc dùng window.Xom.toast(msg) và window.Xom.onTab(id, fn) nếu cần. */
(() => {
  const DOCS = [
    { g: 'Nền tảng', file: 'bun.html', title: 'Bun', short: 'Runtime, workspaces, test', color: 'var(--sun)' },
    { g: 'Nền tảng', file: 'typescript-zod.html', title: 'TypeScript + zod', short: 'Kiểu dữ liệu, schema dùng chung', color: 'var(--sky)' },
    { g: 'Giao diện', file: 'nextjs-react.html', title: 'Next.js + React', short: 'Bảng tin, hồ sơ, vỏ ứng dụng', color: 'var(--ink2)' },
    { g: 'Giao diện', file: 'phaser-tiled.html', title: 'Phaser + Tiled', short: 'Bản đồ 2D, avatar, va chạm', color: 'var(--leaf)' },
    { g: 'Realtime', file: 'websocket-realtime.html', title: 'WebSocket & Gateway', short: 'Đồng bộ vị trí, tick, nội suy', color: 'var(--sky)' },
    { g: 'Realtime', file: 'yjs-crdt.html', title: 'Yjs + Hocuspocus', short: 'CRDT, bảng trắng, ghi chú chung', color: 'var(--leaf)' },
    { g: 'Video & ảnh', file: 'webrtc-livekit.html', title: 'WebRTC + LiveKit', short: 'SFU, proximity video, TURN', color: 'var(--plum)' },
    { g: 'Video & ảnh', file: 'video-codec.html', title: 'Codec & băng thông', short: 'VP8/VP9/AV1, simulcast, SVC, cấu hình', color: 'var(--plum)' },
    { g: 'Video & ảnh', file: 'mediapipe.html', title: 'MediaPipe', short: 'Làm mờ nền, nhận diện khuôn mặt', color: 'var(--plum)' },
    { g: 'Backend & dữ liệu', file: 'hono-nestjs.html', title: 'NestJS / Hono', short: 'Viết REST API, OpenAPI', color: 'var(--clay)' },
    { g: 'Backend & dữ liệu', file: 'postgres-prisma.html', title: 'PostgreSQL + Drizzle', short: 'Bảng, transaction, sổ cái Xu', color: 'var(--sky)' },
    { g: 'Backend & dữ liệu', file: 'redis-streams.html', title: 'Redis + Streams', short: 'Cache, pub/sub, hàng đợi', color: 'var(--clay)' },
    { g: 'Hạ tầng', file: 'railway.html', title: 'Railway', short: 'Deploy service và database', color: 'var(--plum)' },
    { g: 'Hạ tầng', file: 'cloudflare.html', title: 'Cloudflare', short: 'DNS, Workers, R2, Turnstile', color: 'var(--sun)' },
    { g: 'Hạ tầng', file: 'testing-observability.html', title: 'Kiểm thử & giám sát', short: 'bun test, Playwright, k6, Sentry', color: 'var(--leaf)' }
  ];
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} }
  };
  const docId = document.body.dataset.doc || 'index';
  const docIdx = DOCS.findIndex(d => d.file === docId + '.html');
  const doc = DOCS[docIdx];
  const tabHooks = {};

  // theme
  const saved = store.get('xom-theme');
  if (saved) document.documentElement.dataset.theme = saved;
  const isDark = () => document.documentElement.dataset.theme === 'dark' ||
    (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

  // ---------- shell ----------
  const main = $('main');
  const header = document.createElement('header');
  header.className = 'top';
  header.innerHTML = `<div class="top-in">
    <a class="brand" href="index.html" title="Về trang tổng hợp">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="10" width="28" height="20" rx="4" fill="var(--clay)"/><path d="M0 13 16 2l16 11" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="13" y="19" width="6" height="11" rx="1.5" fill="var(--bg)"/><circle cx="24" cy="7" r="3" fill="var(--sun)"/></svg>
      Xóm <small>· Học stack${doc ? ' · ' + doc.title : ''}</small></a>
    <nav class="tabs" role="tablist" id="tabs"></nav>
    <button class="theme" id="theme" title="Đổi giao diện sáng/tối" aria-label="Đổi giao diện sáng/tối"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
  </div>`;
  document.body.prepend(header);

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  const lnav = document.createElement('aside');
  lnav.className = 'side lnav';
  lnav.setAttribute('aria-label', 'Các doc về stack');
  const rnav = document.createElement('aside');
  rnav.className = 'side rnav';
  rnav.setAttribute('aria-label', 'Mục lục');
  rnav.innerHTML = `<h4>Trên trang này</h4><ol id="toc"></ol><div class="prog"><i id="prog"></i></div>
    <div class="meta">Một phần của bộ tài liệu <a href="../index.html">Xóm v2</a>.<br>Phím <b>←</b> <b>→</b> để chuyển tab.</div>`;
  main.replaceWith(wrap);
  wrap.append(lnav, main, rnav);
  const pager = document.createElement('div');
  pager.className = 'next';
  pager.id = 'pager';
  main.append(pager);
  const toastEl = document.createElement('div');
  toastEl.className = 'toast';
  document.body.append(toastEl);

  $('#theme').onclick = () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    store.set('xom-theme', next);
  };

  // ---------- left nav: mọi doc ----------
  const tabs = $$('.tab', main);
  let html = `<h4>Học stack</h4><a class="doc${docId === 'index' ? ' on' : ''}" href="index.html"><span class="dot" style="background:var(--ink)"></span>Tổng hợp</a>`;
  let lastG = '';
  DOCS.forEach(d => {
    if (d.g !== lastG) { html += `<div class="grpname">${d.g}</div>`; lastG = d.g; }
    const on = d === doc;
    html += `<a class="doc${on ? ' on' : ''}" href="${d.file}"><span class="dot" style="background:${d.color}"></span>${d.title}</a>`;
    if (on && tabs.length) html += `<ul>${tabs.map(t => `<li><a href="#${t.id}" data-tab="${t.id}">${t.dataset.title}</a></li>`).join('')}</ul>`;
  });
  lnav.innerHTML = html;

  // ---------- tabs ----------
  const tabBar = $('#tabs');
  tabs.forEach((sec, i) => {
    const b = document.createElement('button');
    b.setAttribute('role', 'tab');
    b.dataset.tab = sec.id;
    b.innerHTML = `<span class="n">${String(i + 1).padStart(2, '0')}</span>${sec.dataset.title}`;
    b.onclick = () => go(sec.id);
    tabBar.append(b);
  });
  if (tabs.length < 2) tabBar.style.visibility = 'hidden';

  let current, observer;
  function go(id, sec) {
    const tab = document.getElementById(id) && tabs.includes(document.getElementById(id)) ? document.getElementById(id) : tabs[0];
    if (!tab) return;
    current = tab;
    tabs.forEach(s => s.classList.toggle('on', s === tab));
    $$('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab.id));
    $$('.lnav li a').forEach(a => a.classList.toggle('cur', a.dataset.tab === tab.id));
    $(`#tabs button[data-tab="${tab.id}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    const hs = $$('h2[id]', tab);
    $('#toc').innerHTML = hs.map(h => `<li><a href="#${tab.id}/${h.id}" data-sec="${h.id}">${h.textContent}</a></li>`).join('');
    const i = tabs.indexOf(tab), p = tabs[i - 1], n = tabs[i + 1];
    const nextDoc = DOCS[docIdx + 1], prevDoc = DOCS[docIdx - 1];
    pager.innerHTML =
      (p ? `<button data-go="${p.id}"><span>← Trước</span>${p.dataset.title}</button>`
         : prevDoc ? `<a href="${prevDoc.file}"><span>← Doc trước</span>${prevDoc.title}</a>` : '') +
      (n ? `<button class="nx" data-go="${n.id}"><span>Tiếp →</span>${n.dataset.title}</button>`
         : nextDoc ? `<a class="nx" href="${nextDoc.file}"><span>Doc tiếp theo →</span>${nextDoc.title}</a>`
         : `<a class="nx" href="index.html"><span>Xong →</span>Về trang tổng hợp</a>`);
    $$('#pager button').forEach(b => b.onclick = () => go(b.dataset.go));
    history.replaceState(null, '', '#' + tab.id + (sec ? '/' + sec : ''));
    store.set('xom-stack-tab:' + docId, tab.id);
    spy(hs);
    (tabHooks[tab.id] || []).forEach(fn => { try { fn(tab); } catch (e) { console.error(e); } });
    if (sec && document.getElementById(sec)) document.getElementById(sec).scrollIntoView();
    else window.scrollTo(0, 0);
  }
  function mark(id) { $$('#toc a').forEach(a => a.classList.toggle('cur', a.dataset.sec === id)); }
  function spy(hs) {
    observer?.disconnect();
    if (!hs.length) return;
    mark(hs[0].id);
    observer = new IntersectionObserver(es => {
      const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (vis[0]) mark(vis[0].target.id);
    }, { rootMargin: '-90px 0px -65% 0px' });
    hs.forEach(h => observer.observe(h));
  }

  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const [t, s] = a.getAttribute('href').slice(1).split('/');
    if (!document.getElementById(t)) return;
    e.preventDefault();
    if (current && current.id === t && s) { document.getElementById(s)?.scrollIntoView({ behavior: 'smooth' }); history.replaceState(null, '', '#' + t + '/' + s); }
    else go(t, s);
  });
  addEventListener('scroll', () => {
    const h = document.documentElement;
    $('#prog').style.width = Math.min(100, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight) * 100) + '%';
  }, { passive: true });
  addEventListener('keydown', e => {
    if (e.target.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const i = tabs.indexOf(current);
    if (e.key === 'ArrowRight' && tabs[i + 1]) go(tabs[i + 1].id);
    if (e.key === 'ArrowLeft' && tabs[i - 1]) go(tabs[i - 1].id);
  });

  // ---------- code: tô màu + nút copy ----------
  if (window.hljs) $$('pre code[class*="language-"]').forEach(el => window.hljs.highlightElement(el));
  $$('pre').forEach(pre => {
    const box = pre.closest('.code');
    const btn = document.createElement('button');
    btn.className = 'copy';
    btn.textContent = 'Copy';
    btn.onclick = async () => {
      try { await navigator.clipboard.writeText(pre.innerText.replace(/\nCopy$/, '')); btn.textContent = 'Đã copy'; }
      catch { btn.textContent = 'Không copy được'; }
      setTimeout(() => btn.textContent = 'Copy', 1400);
    };
    const fname = box && $('.fname', box);
    if (fname) fname.append(btn); else { pre.style.position = 'relative'; pre.append(btn); }
  });

  // ---------- quiz: <div class="quiz"><div class="q">…</div><button data-ok>…</button><button>…</button><div class="why">…</div></div> ----------
  $$('.quiz').forEach(q => {
    $$('button', q).forEach(b => b.addEventListener('click', () => {
      if (q.classList.contains('done')) return;
      q.classList.add('done');
      b.classList.add(b.hasAttribute('data-ok') ? 'right' : 'wrong');
      $$('button[data-ok]', q).forEach(r => r.classList.add('right'));
    }));
  });

  window.Xom = {
    DOCS,
    toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastEl.t); toastEl.t = setTimeout(() => toastEl.classList.remove('on'), 1800); },
    onTab(id, fn) { (tabHooks[id] ||= []).push(fn); if (current && current.id === id) fn(current); },
    isDark
  };

  const [h0, h1] = location.hash.slice(1).split('/');
  if (tabs.length) go(h0 || store.get('xom-stack-tab:' + docId) || tabs[0].id, h1);
})();
