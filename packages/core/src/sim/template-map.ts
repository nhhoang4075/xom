/** Bản đồ theo mẫu xóm. Dùng chung cho api (tạo hàng `zones`) và world (nạp bản đồ) để hai bên không lệch nhau. */
import type { MapData } from "./map.ts";
import { TEST_MAP_DATA } from "./test-map.ts";

/**
 * Dữ liệu bản đồ của một mẫu xóm (`template_key`).
 * TODO(spec/12): per-template maps. Hiện mọi mẫu dùng {@link TEST_MAP_DATA}.
 */
export function templateMap(_templateKey: string): MapData {
  return TEST_MAP_DATA;
}
