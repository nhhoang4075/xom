import { getWearable, type LookLayer } from "@xom/core/catalog/wearables";
import type { Look, LookPart } from "@xom/protocol";

/** Thứ tự vẽ các lớp, dưới → trên (spec/13 mục 4). */
export const DRAW_ORDER: readonly LookLayer[] = ["body", "outfit", "hair", "accessory"];

/** Một sheet cần tải để dựng diện mạo. */
export interface SheetRef {
  readonly layer: LookLayer;
  /** Đường dẫn tương đối dưới thư mục asset: `<layer>/<item-key-kebab>[-<variant>].png` (spec/13 mục 9). */
  readonly path: string;
  readonly mirrorRight: boolean;
}

/** Đường dẫn file của một phần diện mạo; ném lỗi nếu món không có trong catalog hoặc không thuộc lớp này. */
export function sheetRef(layer: LookLayer, part: LookPart): SheetRef {
  const item = getWearable(part.itemKey);
  if (!item || item.layer !== layer) throw new Error(`món ${part.itemKey} không thuộc lớp ${layer}`);
  if (item.variants.length > 0 && (!part.variant || !item.variants.includes(part.variant))) {
    throw new Error(`món ${part.itemKey} không có biến thể ${part.variant ?? "(trống)"}`);
  }
  const name = part.itemKey.replaceAll("_", "-");
  return {
    layer,
    path: `${layer}/${name}${part.variant ? `-${part.variant}` : ""}.png`,
    mirrorRight: item.mirrorRight,
  };
}

/** Các sheet của một diện mạo theo thứ tự vẽ; lớp để trống (`null`) bị bỏ qua. */
export function lookSheetRefs(look: Look): SheetRef[] {
  return DRAW_ORDER.flatMap((layer) => {
    const part = look[layer];
    return part ? [sheetRef(layer, part)] : [];
  });
}
