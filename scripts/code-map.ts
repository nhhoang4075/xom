// `bun run code-map`: sinh docs/code/symbols.html, bảng tra mọi symbol được export trong apps/* và packages/*.
// Nội dung lấy từ JSDoc trong code, nên muốn sửa giải thích thì sửa chú thích trong code rồi chạy lại.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import * as ts from "typescript";

const root = join(import.meta.dir, "..");
const OUT = join(root, "docs/code/symbols.html");

/** Thứ tự hiện trên trang: từ hợp đồng chung tới app. */
const GROUPS: { dir: string; title: string; note: string }[] = [
  {
    dir: "packages/protocol/src",
    title: "@xom/protocol",
    note: "Hợp đồng: tin realtime, DTO REST, sự kiện bus, enum.",
  },
  { dir: "packages/core/src", title: "@xom/core", note: "Luật thuần, SpaceSim, catalog, port. Không I/O." },
  { dir: "packages/db/src", title: "@xom/db", note: "Bảng Drizzle, query, seed." },
  { dir: "packages/services/src", title: "@xom/services", note: "Use case: nhận port và db qua tham số." },
  {
    dir: "packages/adapters/src",
    title: "@xom/adapters",
    note: "Cài đặt port bằng dịch vụ thật hoặc bản giả.",
  },
  { dir: "apps/api/src", title: "apps/api", note: "REST (NestJS)." },
  { dir: "apps/world/src", title: "apps/world", note: "WebSocket, chạy SpaceSim." },
  { dir: "apps/worker/src", title: "apps/worker", note: "Đọc EventBus, áp luật thưởng và nhắc lịch." },
  { dir: "apps/web/src", title: "apps/web", note: "Giao diện (Next.js)." },
];

type Kind = "type" | "interface" | "const" | "function" | "class" | "method" | "enum";
interface Sym {
  name: string;
  kind: Kind;
  file: string;
  line: number;
  doc: string;
  signature: string;
  id: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.endsWith(".d.ts") ? [p] : [];
  });
}

const isExported = (n: ts.Node) =>
  ts.canHaveModifiers(n) &&
  (ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false);

/** Văn bản JSDoc gần nhất của node (bỏ dấu `*`, giữ xuống dòng). */
function docOf(n: ts.Node, sf: ts.SourceFile): string {
  const docs = (n as { jsDoc?: ts.JSDoc[] }).jsDoc;
  const last = docs?.[docs.length - 1];
  if (!last) return "";
  const raw = sf.text.slice(last.getStart(sf), last.getEnd());
  return raw
    .replace(/^\/\*\*\s?/, "")
    .replace(/\s*\*\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*\s?/, ""))
    .join("\n")
    .trim();
}

/** Dòng khai báo, cắt ngắn: cho người đọc thấy hình dạng mà không cần mở file. */
function signatureOf(n: ts.Node, sf: ts.SourceFile): string {
  let text = sf.text.slice(n.getStart(sf, false), n.getEnd());
  text = text.replace(/^export\s+(declare\s+)?/, "");
  const firstLine = text.split("\n")[0] ?? "";
  if (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) return firstLine.replace(/\s*\{\s*$/, "");
  if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n)) return firstLine.replace(/\s*\{\s*$/, "");
  return firstLine.length > 140 ? `${firstLine.slice(0, 140)}…` : firstLine;
}

function collect(file: string): Sym[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const rel = relative(root, file);
  const out: Sym[] = [];
  const add = (node: ts.Node, docNode: ts.Node, name: string, kind: Kind) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    out.push({
      name,
      kind,
      file: rel,
      line,
      doc: docOf(docNode, sf),
      signature: signatureOf(node, sf),
      id: "",
    });
  };
  for (const st of sf.statements) {
    if (!isExported(st)) continue;
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations)
        if (ts.isIdentifier(d.name)) add(st, st, d.name.text, "const");
    } else if (ts.isFunctionDeclaration(st) && st.name) add(st, st, st.name.text, "function");
    else if (ts.isTypeAliasDeclaration(st)) add(st, st, st.name.text, "type");
    else if (ts.isInterfaceDeclaration(st)) add(st, st, st.name.text, "interface");
    else if (ts.isEnumDeclaration(st)) add(st, st, st.name.text, "enum");
    else if (ts.isClassDeclaration(st) && st.name) {
      const cls = st.name.text;
      add(st, st, cls, "class");
      for (const m of st.members) {
        const priv = ts
          .getModifiers(m)
          ?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword || x.kind === ts.SyntaxKind.ProtectedKeyword);
        if (priv || !m.name || !ts.isIdentifier(m.name) || ts.isConstructorDeclaration(m)) continue;
        if (ts.isMethodDeclaration(m) || ts.isGetAccessorDeclaration(m))
          add(m, m, `${cls}.${m.name.text}`, "method");
      }
    }
  }
  return out;
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** JSDoc → HTML tối giản: `code`, {@link X} thành link tới symbol, dòng `- ` thành danh sách. */
function docHtml(doc: string, ids: Map<string, string>): string {
  if (!doc) return '<p class="nodoc">Chưa có chú thích.</p>';
  const inline = (s: string) =>
    esc(s)
      .replace(/\{@link\s+([\w.]+)\s*\}/g, (_, n: string) =>
        ids.has(n) ? `<a href="#${ids.get(n)}"><code>${n}</code></a>` : `<code>${n}</code>`,
      )
      .replace(/`([^`]+)`/g, (_, c: string) => {
        const target = ids.get(c);
        return target ? `<a href="#${target}"><code>${c}</code></a>` : `<code>${c}</code>`;
      });
  const html: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) html.push(`<ul>${list.map((l) => `<li>${l}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const para of doc.split(/\n\s*\n/)) {
    for (const line of para.split("\n")) {
      const m = /^\s*[-•]\s+(.*)$/.exec(line);
      if (m?.[1]) list.push(inline(m[1]));
      else {
        flush();
        if (line.trim()) html.push(`<p>${inline(line)}</p>`);
      }
    }
    flush();
  }
  // các dòng liền nhau trong một đoạn được nối lại thành một <p>
  return html.join("").replace(/<\/p><p>/g, " ");
}

const groups = GROUPS.map((g) => {
  const syms = walk(join(root, g.dir)).sort().flatMap(collect);
  return { ...g, syms };
});

// id duy nhất. Tên chỉ khai báo trong một file (kể cả cặp schema zod + type cùng tên) thì khai báo đầu
// lấy id = tên, các khai báo sau thêm hậu tố loại; tên có ở nhiều file thì kèm đường dẫn file.
// Link `Tên` trong chú thích trỏ tới khai báo đầu nếu tên chỉ có ở một file.
const all = groups.flatMap((g) => g.syms);
const filesOf = new Map<string, Set<string>>();
for (const s of all) filesOf.set(s.name, (filesOf.get(s.name) ?? new Set()).add(s.file));
const ids = new Map<string, string>();
const used = new Set<string>();
for (const s of all) {
  const oneFile = filesOf.get(s.name)?.size === 1;
  let id = oneFile ? s.name : `${s.file.replace(/[^\w]+/g, "-")}--${s.name}`;
  if (used.has(id)) id = `${id}--${s.kind}`;
  for (let i = 2; used.has(id); i++) id = `${id}-${i}`;
  used.add(id);
  s.id = id;
  if (oneFile && !ids.has(s.name)) ids.set(s.name, id);
}

const documented = all.filter((s) => s.doc).length;
const KIND_LABEL: Record<Kind, string> = {
  type: "type",
  interface: "interface",
  const: "const",
  function: "function",
  class: "class",
  method: "method",
  enum: "enum",
};

const body = groups
  .map((g) => {
    const byFile = new Map<string, Sym[]>();
    for (const s of g.syms) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
    const files = [...byFile]
      .map(
        ([file, syms]) => `<section class="file" data-file="${esc(file)}">
<h3><a data-zed="${esc(file)}">${esc(file.slice(g.dir.length + 1))}</a></h3>
${syms
  .map(
    (
      s,
    ) => `<article id="${esc(s.id)}" class="sym" data-q="${esc(`${s.name} ${s.doc} ${s.file}`.toLowerCase())}">
<header><span class="k k-${s.kind}">${KIND_LABEL[s.kind]}</span><a class="name" href="#${esc(s.id)}">${esc(s.name)}</a>
<a class="open" data-zed="${esc(s.file)}:${s.line}" title="Mở trong Zed">${esc(s.file)}:${s.line}</a></header>
<pre><code>${esc(s.signature)}</code></pre>
${docHtml(s.doc, ids)}
</article>`,
  )
  .join("\n")}
</section>`,
      )
      .join("\n");
    return `<section class="group" id="g-${esc(g.title.replace(/[^\w]+/g, "-"))}">
<h2>${esc(g.title)} <small>${g.syms.length} symbol</small></h2>
<p class="gnote">${esc(g.note)}</p>
${files}
</section>`;
  })
  .join("\n");

const nav = groups
  .map(
    (g) =>
      `<a href="#g-${esc(g.title.replace(/[^\w]+/g, "-"))}">${esc(g.title)} <span>${g.syms.length}</span></a>`,
  )
  .join("");

const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bảng tra symbol</title>
<meta name="description" content="Mọi type, hằng số, hàm được export trong Xóm, giải thích bằng tiếng Việt, sinh từ JSDoc trong code.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<style>
  :root { --bg:#f6f5f1; --bg2:#ecebe5; --card:#fff; --ink:#1d1c1a; --ink2:#55534d; --ink3:#8a877e; --line:#e3e1d9; --accent:#b4532a;
    --t-type:#3d6fb6; --t-const:#2f7d4f; --t-fn:#8a4fb0; --t-class:#b4532a; --code:#f1f0ea; }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg:#141412; --bg2:#1d1c1a; --card:#1b1a18; --ink:#efede6; --ink2:#b9b6ac; --ink3:#86837a; --line:#2c2b27;
    --accent:#e08a5f; --t-type:#7fa6e0; --t-const:#6cc08e; --t-fn:#c49ae0; --t-class:#e08a5f; --code:#23221f; } }
  :root[data-theme="dark"] { --bg:#141412; --bg2:#1d1c1a; --card:#1b1a18; --ink:#efede6; --ink2:#b9b6ac; --ink3:#86837a; --line:#2c2b27;
    --accent:#e08a5f; --t-type:#7fa6e0; --t-const:#6cc08e; --t-fn:#c49ae0; --t-class:#e08a5f; --code:#23221f; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.6 "Be Vietnam Pro", system-ui, sans-serif; }
  .wrap { display:grid; grid-template-columns:240px minmax(0,1fr); gap:32px; max-width:1240px; margin:0 auto; padding:0 16px; }
  nav { position:sticky; top:0; align-self:start; padding:32px 0; }
  nav b { display:block; font:600 12px "JetBrains Mono", monospace; letter-spacing:.06em; text-transform:uppercase; color:var(--ink3); margin-bottom:10px; }
  nav a { display:flex; justify-content:space-between; padding:5px 10px; border-radius:8px; color:var(--ink2); text-decoration:none; font-size:14px; }
  nav a:hover { background:var(--bg2); color:var(--ink); }
  nav a span { color:var(--ink3); font-size:12px; }
  nav .links { margin-top:18px; border-top:1px solid var(--line); padding-top:12px; }
  main { padding:32px 0 80px; min-width:0; }
  h1 { font-size:30px; letter-spacing:-.02em; margin:0 0 6px; }
  .lead { color:var(--ink2); max-width:72ch; margin:0 0 18px; }
  .search { position:sticky; top:0; z-index:2; background:var(--bg); padding:10px 0 14px; }
  .search input { width:100%; font:inherit; padding:10px 14px; border-radius:10px; border:1px solid var(--line); background:var(--card); color:var(--ink); }
  .search small { color:var(--ink3); display:block; margin-top:6px; }
  .zedroot { color:var(--ink2); font-size:14px; }
  .zedroot input { font:inherit; font-family:"JetBrains Mono",monospace; font-size:13px; width:min(100%,420px); padding:6px 10px; border-radius:8px; border:1px solid var(--line); background:var(--card); color:var(--ink); }
  .zedroot small { color:var(--ink3); }
  h2 { font-size:22px; margin:36px 0 2px; } h2 small { color:var(--ink3); font-weight:500; font-size:13px; }
  .gnote { color:var(--ink2); margin:0 0 10px; }
  h3 { font:600 14px "JetBrains Mono", monospace; margin:22px 0 8px; } h3 a { color:var(--ink2); text-decoration:none; }
  .sym { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 14px; margin-bottom:8px; scroll-margin-top:90px; }
  .sym:target { outline:2px solid var(--accent); }
  .sym header { display:flex; flex-wrap:wrap; align-items:baseline; gap:8px; }
  .name { font:600 15px "JetBrains Mono", monospace; color:var(--ink); text-decoration:none; }
  .open { margin-left:auto; font:12px "JetBrains Mono", monospace; color:var(--ink3); text-decoration:none; }
  .open:hover { color:var(--accent); }
  .k { font:600 11px "JetBrains Mono", monospace; padding:1px 7px; border-radius:6px; background:var(--bg2); }
  .k-type, .k-interface, .k-enum { color:var(--t-type); } .k-const { color:var(--t-const); }
  .k-function, .k-method { color:var(--t-fn); } .k-class { color:var(--t-class); }
  pre { margin:8px 0; background:var(--code); border-radius:8px; padding:8px 10px; overflow-x:auto; }
  pre code { font:12.5px/1.5 "JetBrains Mono", monospace; }
  .sym p { margin:6px 0 0; max-width:80ch; } .sym ul { margin:6px 0 0; padding-left:20px; }
  code { font:13px "JetBrains Mono", monospace; background:var(--code); padding:0 4px; border-radius:4px; }
  .sym a code { color:var(--accent); }
  .nodoc { color:var(--ink3); font-style:italic; }
  .hide { display:none; }
  @media (max-width:860px) { .wrap { grid-template-columns:1fr; gap:0; } nav { position:static; padding:20px 0 0; } }
</style>
</head>
<body>
<div class="wrap">
<nav>
  <b>Package</b>
  ${nav}
  <div class="links"><a href="luong.html">Đọc code theo luồng</a><a href="typescript.html">Mẫu TypeScript hay gặp</a><a href="nestjs.html">NestJS trong Xóm</a><a href="contracts.html">Contract trong Xóm</a><a href="react.html">React trong Xóm</a><a href="../bao-mat.html">Bảo mật trong Xóm</a></div>
</nav>
<main>
  <h1>Bảng tra symbol</h1>
  <p class="lead">${all.length} type, hằng số, hàm và class được export; ${documented} có chú thích. Trang sinh tự động từ JSDoc trong code bằng <code>bun run code-map</code>. Bấm đường dẫn bên phải để mở đúng dòng trong Zed.</p>
  <p class="zedroot"><label>Thư mục repo trên máy bạn (để mở bằng Zed): <input id="root" type="text" placeholder="/Users/ban/Personal/xom" autocomplete="off" spellcheck="false"></label> <small id="rootnote"></small></p>
  <div class="search"><input id="q" type="search" placeholder="Tìm theo tên hoặc nội dung giải thích, ví dụ: knock, Xu, token…" autocomplete="off"><small id="hits"></small></div>
  ${body}
</main>
</div>
<script>
  // File sinh ra chỉ chứa đường dẫn trong repo (data-zed); link zed:// ghép ở trình duyệt từ thư mục repo của người xem,
  // nên trang giống nhau trên mọi máy và mọi worktree. Mở bằng file:// thì tự suy ra; qua http thì nhập một lần (lưu trong trình duyệt).
  const rootInput = document.getElementById("root"), rootNote = document.getElementById("rootnote");
  const ROOT_KEY = "xom.codeMap.repoRoot";
  const fromFileUrl = location.protocol === "file:" ? decodeURIComponent(location.pathname).replace(/[/]docs[/]code[/][^/]*$/, "") : "";
  let saved = "";
  try { saved = localStorage.getItem(ROOT_KEY) || ""; } catch {}
  function applyRoot(root) {
    root = root.trim().replace(/[/]+$/, "");
    for (const a of document.querySelectorAll("a[data-zed]")) {
      if (root) a.href = "zed://file" + root + "/" + a.dataset.zed; else a.removeAttribute("href");
    }
    rootNote.textContent = root ? "" : "Chưa có: đường dẫn hiện ở dạng chữ, không bấm được.";
  }
  rootInput.value = saved || fromFileUrl;
  applyRoot(rootInput.value);
  rootInput.addEventListener("change", () => {
    try { localStorage.setItem(ROOT_KEY, rootInput.value.trim()); } catch {}
    applyRoot(rootInput.value);
  });
  const q = document.getElementById("q"), hits = document.getElementById("hits");
  const syms = [...document.querySelectorAll(".sym")], files = [...document.querySelectorAll(".file")], groups = [...document.querySelectorAll(".group")];
  q.addEventListener("input", () => {
    const words = q.value.toLowerCase().trim().split(/\\s+/).filter(Boolean);
    let n = 0;
    for (const s of syms) { const ok = words.every((w) => s.dataset.q.includes(w)); s.classList.toggle("hide", !ok); if (ok) n++; }
    for (const f of files) f.classList.toggle("hide", !f.querySelector(".sym:not(.hide)"));
    for (const g of groups) g.classList.toggle("hide", !g.querySelector(".sym:not(.hide)"));
    hits.textContent = words.length ? n + " kết quả" : "";
  });
</script>
</body>
</html>
`;

writeFileSync(OUT, html);
console.log(`docs/code/symbols.html: ${all.length} symbol, ${documented} có chú thích`);
