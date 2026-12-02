import type { MapData } from "./map.ts";

export const TEST_ZONE_MEETING = "0198a000-0000-7000-8000-000000000001";
export const TEST_ZONE_LIBRARY = "0198a000-0000-7000-8000-000000000002";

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
    {
      zoneId: TEST_ZONE_MEETING,
      mapKey: "meeting-a",
      name: "Phòng họp A",
      privacy: "open",
      mode: "talk",
      rect: { tx: 14, ty: 2, tw: 8, th: 6 },
    },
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
