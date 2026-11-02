import type { Look } from "@xom/protocol";
import { composeLayers } from "#src/look/compose.ts";
import { BUILT_SHEET, type SheetSpec } from "#src/look/layout.ts";
import type { Rgba } from "#src/look/rgba.ts";
import { lookSheetRefs } from "#src/look/sheet-refs.ts";

/** Tải một sheet theo đường dẫn tương đối (`outfit/outfit-03-02.png`), trả về pixel. Bản cho trình duyệt: `createSheetLoader`. */
export type SheetLoader = (path: string) => Promise<Rgba>;

/**
 * Dựng sheet cuối của một diện mạo (spec/13 mục 8): tải sheet từng lớp, ghép theo thứ tự vẽ, lật hàng trái sang hàng phải.
 * Mặc định dùng sheet đã phóng x2 (192 x 832). Việc đặt tên texture theo `lookKey` và thêm vào Phaser là của nơi gọi.
 */
export async function bakeLook(
  look: Look,
  loadSheet: SheetLoader,
  spec: SheetSpec = BUILT_SHEET,
): Promise<Rgba> {
  const refs = lookSheetRefs(look);
  const layers = await Promise.all(
    refs.map(async (ref) => ({ rgba: await loadSheet(ref.path), mirrorRight: ref.mirrorRight })),
  );
  return composeLayers(layers, spec);
}
