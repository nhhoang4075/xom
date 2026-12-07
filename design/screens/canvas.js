(() => {
  const W = 1280;
  const css = document.getElementById("appcss").textContent;
  const sprite = document.getElementById("spritesrc").textContent;
  const cv = document.getElementById("cv");
  const side = document.getElementById("side");
  const tpl = document.getElementById("src").content;
  const boards = [];
  let zoom = 0.5;
  let theme = "light";

  const docFor = (nodes, plain, full) =>
    "<!doctype html><html lang=vi data-theme=" + theme + "><head><meta charset=utf-8><link href=\"" + window.XOM_FONTS + "\" rel=stylesheet><style>" + css +
    "html,body{height:auto;overflow:" + (full ? "auto" : "hidden") + ";background:var(--xom-color-bg)}" +
    "body>.frame>.screen{--vh:" + (full ? "100vh" : "800px") + ";height:var(--vh)!important;overflow:auto}" +
    "body{width:" + W + "px;margin:0;" + (plain ? "padding:32px" : "") + "}" +
    ".frame{padding:0;background:none;box-shadow:none;border-radius:0}.frame-bar{display:none}.screen{border-radius:0}.frame+.frame{margin-top:24px}" +
    "</style></head><body>" + sprite + nodes.map((n) => n.outerHTML).join("") + "</body></html>";

  const measure = (b) => {
    const d = b.iframe.contentDocument;
    if (!d || !d.body) return;
    const h = Math.ceil(d.documentElement.scrollHeight);
    if (h && h !== b.h) {
      b.h = h;
      b.iframe.style.height = h + "px";
      layout(b);
    }
  };

  const layout = (b) => {
    b.box.style.width = W * zoom + "px";
    b.box.style.height = b.h * zoom + "px";
    b.iframe.style.width = W + "px";
    b.iframe.style.transform = "scale(" + zoom + ")";
    b.meta.textContent = W + " × " + b.h;
  };

  const openFull = (b) => {
    const over = document.getElementById("over");
    const scroller = document.getElementById("over-s");
    scroller.innerHTML = "";
    const f = document.createElement("iframe");
    over.classList.add("show");
    const vh = scroller.clientHeight;
    f.srcdoc = docFor(b.nodes, b.plain, true);
    f.style.width = W + "px";
    f.style.height = vh + "px";
    scroller.appendChild(f);
    document.getElementById("over-t").textContent = b.title;
    document.getElementById("over-m").textContent = W + " × " + vh + " · 100% theo cửa sổ của bạn";
  };

  const closeFull = () => document.getElementById("over").classList.remove("show");

  const makeBoard = (group, parent) => {
    const el = document.createElement("div");
    el.className = "cv-board";
    const label = document.createElement("div");
    label.className = "cv-label";
    const code = group.code ? "<span class=m>" + group.code + "</span>" : "";
    label.innerHTML = "<b>" + group.title + "</b>" + code + "<span class=m data-m></span><button>Mở 100%</button>";
    const box = document.createElement("div");
    box.className = "cv-box";
    const iframe = document.createElement("iframe");
    iframe.setAttribute("scrolling", "no");
    const plain = !group.nodes.some((n) => n.classList.contains("frame"));
    iframe.srcdoc = docFor(group.nodes, plain);
    box.appendChild(iframe);
    el.appendChild(label);
    el.appendChild(box);
    if (group.notes.length) {
      const cap = document.createElement("div");
      cap.className = "cv-cap";
      cap.innerHTML = group.notes.map((n) => n.outerHTML).join("");
      el.appendChild(cap);
    }
    parent.appendChild(el);
    const b = { el, box, iframe, h: 400, title: group.title, nodes: group.nodes, plain, meta: label.querySelector("[data-m]") };
    iframe.addEventListener("load", () => {
      measure(b);
      setTimeout(() => measure(b), 400);
      setTimeout(() => measure(b), 1600);
    });
    label.querySelector("button").addEventListener("click", () => openFull(b));
    box.addEventListener("dblclick", () => openFull(b));
    layout(b);
    boards.push(b);
    return b;
  };

  const sections = [];
  Array.from(tpl.children).forEach((n) => {
    if (n.tagName === "SECTION") sections.push({ id: n.id, head: n.querySelector(".sec-head"), kids: Array.from(n.children) });
    else if (sections.length) sections[sections.length - 1].kids.push(n);
  });
  sections.forEach((sec) => {
    const wrap = document.createElement("section");
    wrap.className = "cv-sec";
    wrap.id = sec.id;
    const head = sec.head;
    const sideH = document.createElement("h4");
    const eb = head ? head.querySelector(".eyebrow") : null;
    sideH.textContent = eb ? eb.textContent : sec.id;
    side.appendChild(sideH);
    if (head) {
      const hd = document.createElement("div");
      hd.className = "cv-sec-head";
      hd.innerHTML = head.innerHTML;
      wrap.appendChild(hd);
    }
    const row = document.createElement("div");
    row.className = "cv-row";
    wrap.appendChild(row);
    const groups = [];
    let cur = null;
    sec.kids.forEach((n) => {
      if (n.classList.contains("sec-head")) return;
      if (n.classList.contains("sub")) {
        const h3 = n.querySelector("h3");
        const ey = n.querySelector(".eyebrow");
        const title = h3 ? h3.textContent : "";
        const m = /^(S\d+(?:\s*[–-]\s*S?\d+)?)\s*·\s*(.*)$/.exec(title);
        cur = { title: m ? m[2] : title, baseTitle: m ? m[2] : title, code: m ? m[1] : "", nodes: [], notes: [] };
        groups.push(cur);
        return;
      }
      if (cur && n.tagName === "DIV" && n.className === "eyebrow") {
        cur = { title: cur.baseTitle + " · " + n.textContent.trim(), baseTitle: cur.baseTitle, code: cur.code, nodes: [], notes: [] };
        groups.push(cur);
        return;
      }
      if (!cur) {
        cur = { title: head ? head.querySelector("h2").textContent : "Mở đầu", baseTitle: "", code: "", nodes: [], notes: [] };
        groups.push(cur);
      }
      if (n.classList.contains("spec-note") || n.classList.contains("note")) cur.notes.push(n);
      else cur.nodes.push(n);
    });
    groups.filter((g) => g.nodes.length).forEach((g) => {
      const b = makeBoard(g, row);
      const a = document.createElement("a");
      a.innerHTML = "<span class=c>" + (g.code || "") + "</span>" + g.title;
      a.addEventListener("click", () => {
        const r = b.el.getBoundingClientRect();
        cv.scrollTo({ top: cv.scrollTop + r.top - 84, left: cv.scrollLeft + r.left - 280 });
        side.querySelectorAll("a").forEach((x) => x.classList.toggle("on", x === a));
      });
      side.appendChild(a);
    });
    cv.appendChild(wrap);
  });

  const setZoom = (z) => {
    zoom = Math.max(0.2, Math.min(1.5, z));
    document.getElementById("z-val").textContent = Math.round(zoom * 100) + "%";
    boards.forEach(layout);
  };
  const fit = () => setZoom((cv.clientWidth - 330) / W);
  document.getElementById("z-out").addEventListener("click", () => setZoom(zoom - 0.1));
  document.getElementById("z-in").addEventListener("click", () => setZoom(zoom + 0.1));
  document.getElementById("z-100").addEventListener("click", () => setZoom(1));
  document.getElementById("z-fit").addEventListener("click", fit);
  document.getElementById("over-x").addEventListener("click", closeFull);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFull();
    if (e.key === "+" || e.key === "=") setZoom(zoom + 0.1);
    if (e.key === "-") setZoom(zoom - 0.1);
  });
  cv.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.08 : 0.92));
  }, { passive: false });
  const themeButtons = document.querySelectorAll("#theme button");
  const setTheme = (t) => {
    theme = t;
    themeButtons.forEach((x) => x.classList.toggle("val", x.dataset.t === t));
    boards.forEach((b) => {
      b.iframe.srcdoc = docFor(b.nodes, b.plain);
    });
  };
  themeButtons.forEach((x) => {
    x.classList.toggle("val", x.dataset.t === theme);
    x.addEventListener("click", () => setTheme(x.dataset.t));
  });
  fit();
})();
