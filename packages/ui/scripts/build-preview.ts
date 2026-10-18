// Ghép tokens.css vào design/ui-preview.src.html → design/ui-preview.html (trang tự chứa).
// Chạy: bun run preview (trong packages/ui), sau bun run tokens.
const css = await Bun.file(new URL("../tokens/tokens.css", import.meta.url)).text();
const srcUrl = new URL("../../../design/ui-preview.src.html", import.meta.url);
const src = await Bun.file(srcUrl).text();
if (!src.includes("/*@@TOKENS@@*/")) throw new Error("Thiếu chỗ chèn /*@@TOKENS@@*/");
await Bun.write(
  new URL("../../../design/ui-preview.html", import.meta.url),
  src.replace("/*@@TOKENS@@*/", css),
);
console.log("design/ui-preview.html đã cập nhật");
