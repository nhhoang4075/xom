// Xuất asset avatar từ thân, áo, tóc đã vẽ tay (xem spec/13-avatar.md §3, §9 và quyết định 03/11/2026 trong spec/_decisions.md).
// Cách chạy: bun scripts/export-avatars.ts  rồi mở http://127.0.0.1:4796/design/code-preview.html?export=1 trong trình duyệt.
// Trang xem tự dựng đúng hình đã duyệt (cùng đường ghép với phần xem) rồi gửi từng PNG về máy chủ này; máy chủ chỉ ghi vào
// assets-private/avatars (nguồn, nét 16: 96x416) và assets-private/avatars-build (đã phóng x2: 192x832). Thư mục này không vào repo (giấy phép LimeZu).
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

const root = resolve(import.meta.dir, "..");
const port = Number(process.env.EXPORT_PORT ?? "4796");
const allowed = [join(root, "design") + sep, join(root, "assets-private", "codes") + sep]; // trang xem cùng nguồn gốc nên không cần CORS
let saved = 0;

Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/save") {
      const rel = url.searchParams.get("path") ?? "";
      if (!/^avatars(-build)?\/[a-z0-9\-/]+\.(png|json)$/.test(rel))
        return new Response("đường dẫn không hợp lệ", { status: 400 });
      const out = join(root, "assets-private", rel);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, new Uint8Array(await req.arrayBuffer()));
      saved++;
      return new Response(String(saved));
    }
    if (req.method === "GET") {
      // phục vụ design/ và assets-private/codes để trang xem chạy cùng nguồn gốc
      const rel = decodeURIComponent(url.pathname);
      const file = resolve(root, `.${rel}`);
      if (!existsSync(file) || !allowed.some((p) => realpathSync(file).startsWith(p)))
        return new Response("không có", { status: 404 }); // kiểm trên đường dẫn đã resolve (cả symlink), không phải chuỗi thô
      return new Response(Bun.file(file), { headers: { "Cache-Control": "no-store" } });
    }
    return new Response("không hỗ trợ", { status: 405 });
  },
});
console.log(
  `Mở http://127.0.0.1:${port}/design/code-preview.html?export=1 trong trình duyệt để xuất. Ctrl+C để dừng.`,
);
