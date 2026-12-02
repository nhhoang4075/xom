const css = await Bun.file(new URL("../tokens/tokens.css", import.meta.url)).text();
const srcUrl = new URL("../../../design/ui-preview.src.html", import.meta.url);
const src = await Bun.file(srcUrl).text();
if (!src.includes("/*@@TOKENS@@*/")) throw new Error("Missing the /*@@TOKENS@@*/ insertion marker");
await Bun.write(
  new URL("../../../design/ui-preview.html", import.meta.url),
  src.replace("/*@@TOKENS@@*/", css),
);
console.log("design/ui-preview.html updated");
