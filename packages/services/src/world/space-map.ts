/** Nạp bản đồ của một xóm cho world (chỉ đọc). */
import { type MapData, templateMap } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { spaces, zones } = schema;

/** Bản đồ đã nạp cho một xóm: dữ liệu để dựng `SpaceSim` và danh sách zone có trong DB. */
export interface SpaceMap {
  /** Dữ liệu bản đồ (lưới va chạm, zone, điểm xuất hiện) đưa cho `SpaceSim`. */
  data: MapData;
  /** Zone ids that exist in the `zones` table for this space: only these can be written to zone_visits/chat. */
  persistedZoneIds: Set<string>;
}

/**
 * Nạp bản đồ của một xóm. Dùng `templateMap(template_key)` (hiện mọi mẫu trả `TEST_MAP_DATA`) vì chưa có dữ liệu bản đồ theo từng xóm (template, `maps:build`, `grid.json`, spec/12).
 * Zone trên bản đồ được ghép với dòng bảng `zones` của xóm qua `zone_key = mapKey`; dòng khớp cung cấp id, tên, `privacy`, `mode` thật. Zone không có dòng giữ id mẫu và không được ghi DB.
 */
export async function loadSpaceMap(deps: Pick<Deps, "db">, spaceId: string): Promise<SpaceMap> {
  const { db } = deps;
  const [space] = await db
    .select({ templateKey: spaces.templateKey })
    .from(spaces)
    .where(eq(spaces.id, spaceId));
  const base = templateMap(space?.templateKey ?? "");
  const rows = await db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const byKey = new Map(rows.map((r) => [r.zoneKey, r]));
  const persistedZoneIds = new Set<string>();
  const data: MapData = {
    ...base,
    zones: base.zones.map((z) => {
      const row = byKey.get(z.mapKey);
      if (!row) return z;
      persistedZoneIds.add(row.id);
      return { ...z, zoneId: row.id, name: row.name, privacy: row.privacy, mode: row.mode };
    }),
  };
  return { data, persistedZoneIds };
}

export async function loadZoneSettings(deps: Pick<Deps, "db">, spaceId: string, zoneId: string) {
  const [row] = await deps.db
    .select({ name: zones.name, privacy: zones.privacy, mode: zones.mode })
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)));
  return row ?? null;
}
