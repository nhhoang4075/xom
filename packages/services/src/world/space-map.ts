import { type MapData, templateMap } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { spaces, spaceAreas, zones } = schema;

export interface SpaceMap {
  data: MapData;
  persistedZoneIds: Set<string>;
}

export async function loadSpaceMap(deps: Pick<Deps, "db">, spaceId: string): Promise<SpaceMap> {
  const { db } = deps;
  const [space] = await db
    .select({ templateKey: spaces.templateKey })
    .from(spaces)
    .where(eq(spaces.id, spaceId));
  const base = templateMap(space?.templateKey ?? "");
  const [rows, opened] = await Promise.all([
    db.select().from(zones).where(eq(zones.spaceId, spaceId)),
    db.select({ areaKey: spaceAreas.areaKey }).from(spaceAreas).where(eq(spaceAreas.spaceId, spaceId)),
  ]);
  const unlocked = new Set(opened.map((row) => row.areaKey));
  const byKey = new Map(rows.map((r) => [r.zoneKey, r]));
  const persistedZoneIds = new Set<string>();
  const data: MapData = {
    ...base,
    areas: base.areas.map((area) => ({ ...area, unlocked: area.unlocked || unlocked.has(area.areaKey) })),
    zones: base.zones.map((z) => {
      const row = byKey.get(z.mapKey);
      if (!row) return z;
      persistedZoneIds.add(row.id);
      return { ...z, zoneId: row.id, name: row.name, privacy: "open", mode: row.mode };
    }),
  };
  return { data, persistedZoneIds };
}

export async function loadUnlockedArea(deps: Pick<Deps, "db">, spaceId: string, areaKey: string) {
  const [area] = await deps.db
    .select({ questId: spaceAreas.questId })
    .from(spaceAreas)
    .where(and(eq(spaceAreas.spaceId, spaceId), eq(spaceAreas.areaKey, areaKey)));
  return area ?? null;
}

export async function loadZoneSettings(deps: Pick<Deps, "db">, spaceId: string, zoneId: string) {
  const [row] = await deps.db
    .select({ name: zones.name, privacy: zones.privacy, mode: zones.mode })
    .from(zones)
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)));
  return row ?? null;
}
