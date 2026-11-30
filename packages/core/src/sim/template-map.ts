/** Bản đồ theo mẫu xóm. Dùng chung cho api (tạo hàng `zones`) và world (nạp bản đồ) để hai bên không lệch nhau. */
import type { MapData } from "#src/sim/map.ts";
import { TEAM_OFFICE_MAP_DATA } from "#src/sim/maps/team-office.ts";
import { TEST_MAP_DATA } from "#src/sim/test-map.ts";

/**
 * Dữ liệu bản đồ của một mẫu xóm (`template_key`).
 * `team_office` có bản đồ riêng (F-WLD-02); mẫu khác tạm dùng {@link TEST_MAP_DATA}.
 * TODO(spec/12): per-template maps cho các mẫu còn lại.
 */
export function templateMap(templateKey: string): MapData {
  return templateKey === "team_office" ? TEAM_OFFICE_MAP_DATA : TEST_MAP_DATA;
}
