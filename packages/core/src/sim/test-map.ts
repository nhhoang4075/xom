/** Bản đồ nhỏ dùng cho test và dev: 24 × 14 ô, 2 zone, 1 area khoá, 1 cột. */
import type { MapData } from "./map.ts";

/** ID zone "Phòng họp A" (mở) trong {@link TEST_MAP_DATA}. */
export const TEST_ZONE_MEETING = "0198a000-0000-7000-8000-000000000001";
/** ID zone "Thư viện" (riêng tư) trong {@link TEST_MAP_DATA}. */
export const TEST_ZONE_LIBRARY = "0198a000-0000-7000-8000-000000000002";

/** Dữ liệu bản đồ test: 24 × 14 ô, `#` là tường. Có phòng họp (mở), thư viện (riêng tư), khu `terrace` chưa mở khoá và 2 điểm spawn. */
export const TEST_MAP_DATA: MapData = {
  mapKey: "test-office",
  width: 24,
  height: 14,
  rows: [
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.........#............#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "########################",
  ],
  zones: [
    // Phòng họp: ô x 14..21, y 2..7 (open)
    {
      zoneId: TEST_ZONE_MEETING,
      mapKey: "meeting-a",
      name: "Phòng họp A",
      privacy: "open",
      mode: "talk",
      rect: { tx: 14, ty: 2, tw: 8, th: 6 },
    },
    // Thư viện: ô x 2..7, y 8..11 (private)
    {
      zoneId: TEST_ZONE_LIBRARY,
      mapKey: "library",
      name: "Thư viện",
      privacy: "private",
      mode: "quiet",
      rect: { tx: 2, ty: 8, tw: 6, th: 4 },
    },
  ],
  areas: [
    {
      areaKey: "terrace",
      bounds: { tx: 19, ty: 9, tw: 4, th: 4 },
      gates: [],
      unlocked: false,
    },
  ],
  spawns: [
    { tx: 4, ty: 2 },
    { tx: 6, ty: 2 },
  ],
};
