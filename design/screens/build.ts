import { readdir } from "node:fs/promises";
import { join } from "node:path";

const dir = import.meta.dir;
const tokens = await Bun.file(join(dir, "../../packages/ui/tokens/tokens.css")).text();
const files = await readdir(dir);
const base = await Bun.file(join(dir, "base.css")).text();
const extra = await Promise.all(
  files
    .filter((f) => f.endsWith(".css") && f !== "base.css" && f !== "shell.css")
    .sort()
    .map((f) => Bun.file(join(dir, f)).text()),
);
const shell = await Bun.file(join(dir, "shell.css")).text();
const sprite = await Bun.file(join(dir, "sprite.html")).text();
const parts = files.filter((f) => /^\d\d-.*\.html$/.test(f) && !/^(00|99)-/.test(f)).sort();
const body = (await Promise.all(parts.map((f) => Bun.file(join(dir, f)).text())))
  .join("\n")
  .replace(/<span([^>]*)>(<svg\b[^>]*><use\b[^>]*\/><\/svg>)<\/span>/g, "<span data-ic$1>$2</span>");
const appCss = [tokens, base, ...extra].join("\n");
const fonts =
  "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&family=Source+Serif+4:opsz,wght@8..60,300;8..60,400&display=swap";
const client = await Bun.file(join(dir, "canvas.js")).text();
const html = `<!doctype html>
<html lang="vi" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>Xóm · Thiết kế màn hình và thành phần</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${fonts}" rel="stylesheet">
<style>
${appCss}
${shell}
</style>
</head>
<body>
${sprite}
<div class="cv-top"><span class="brand"><span class="logo-mark"></span>Xóm · Thiết kế màn hình</span><span class="muted t-sm">Mỗi khung đúng kích thước thật</span><span class="sp"></span><div class="cv-zoom" id="theme"><button data-t="light">Sáng</button><button data-t="dark">Tối</button></div><div class="cv-zoom"><button id="z-out" aria-label="Thu nhỏ">−</button><span class="val" id="z-val">50%</span><button id="z-in" aria-label="Phóng to">+</button><button id="z-fit">Vừa</button><button id="z-100">100%</button></div></div>
<aside class="cv-side" id="side"></aside>
<div class="cv" id="cv"></div>
<div class="cv-over" id="over"><div class="over-bar"><b id="over-t"></b><span class="mono" id="over-m" style="opacity:.7"></span><button class="btn sm" id="over-x">Đóng (Esc)</button></div><div class="scroller" id="over-s"></div></div>
<template id="src">
${body}
</template>
<script type="text/plain" id="appcss">
${appCss}
</script>
<script type="text/plain" id="spritesrc">
${sprite}
</script>
<script>
window.XOM_FONTS = ${JSON.stringify(fonts)};
${client}
</script>
</body>
</html>`;
await Bun.write(join(dir, "../ui-screens.html"), html);
console.log(`design/ui-screens.html: ${parts.length} parts, ${(html.length / 1024).toFixed(0)} KB`);
