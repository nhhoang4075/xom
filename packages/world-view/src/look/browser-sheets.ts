/** Phần dính trình duyệt của việc ghép avatar: tải PNG thành pixel và đưa pixel lên canvas. */
import type { SheetLoader } from "#src/look/bake.ts";
import type { Rgba } from "#src/look/rgba.ts";

/**
 * Bộ tải sheet qua `fetch`; mỗi file chỉ tải và giải mã một lần (cache theo đường dẫn, spec/13 mục 8).
 * `baseUrl` là thư mục chứa `body/`, `hair/`, `outfit/` của bản build (ví dụ `/avatars`).
 */
export function createSheetLoader(baseUrl: string): SheetLoader {
  const cache = new Map<string, Promise<Rgba>>();
  const load = async (path: string): Promise<Rgba> => {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/${path}`);
    if (!res.ok) throw new Error(`không tải được sheet ${path}: ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none" });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("không tạo được canvas 2D");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  };
  return (path) => {
    let hit = cache.get(path);
    if (!hit) {
      hit = load(path);
      cache.set(path, hit);
      hit.catch(() => cache.delete(path)); // lỗi mạng thì lần sau thử lại
    }
    return hit;
  };
}

/** Vẽ pixel lên canvas 2D tại (0, 0). */
export function drawRgba(ctx: CanvasRenderingContext2D, rgba: Rgba): void {
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba.data), rgba.width, rgba.height), 0, 0);
}
