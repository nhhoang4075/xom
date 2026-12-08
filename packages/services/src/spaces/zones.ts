import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { UpdateZoneRequest, Zone } from "@xom/protocol";
import { and, asc, count, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { conflict, forbidden, isUniqueViolation, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { zones, zoneAccess } = schema;

export async function renameZone(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  spaceId: string,
  zoneId: string,
  input: z.output<typeof UpdateZoneRequest>,
): Promise<Zone> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "zone.rename")) throw forbidden("Bạn không đổi được tên phòng.");
  const now = deps.clock.now();
  const [row] = await deps.db
    .update(zones)
    .set({ name: input.name, updatedAt: now })
    .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
    .returning()
    .catch((e: unknown) => {
      if (isUniqueViolation(e)) throw conflict("Trong xóm đã có phòng mang tên này.");
      throw e;
    });
  if (!row) throw notFound("Không tìm thấy phòng.");
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "zone.configured",
    v: 1,
    t: now.getTime(),
    spaceId,
    data: { zoneId, name: row.name, privacy: row.privacy, mode: row.mode, accessChanged: false },
  });
  const [access] = await deps.db.select({ n: count() }).from(zoneAccess).where(eq(zoneAccess.zoneId, zoneId));
  return {
    zoneId: row.id,
    mapKey: row.zoneKey,
    name: row.name,
    privacy: row.privacy,
    mode: row.mode,
    accessCount: access?.n ?? 0,
  };
}

export async function listZones(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
): Promise<{ items: Zone[] }> {
  await requireMember(deps, spaceId, actorId);
  const rows = await deps.db
    .select()
    .from(zones)
    .where(eq(zones.spaceId, spaceId))
    .orderBy(asc(zones.zoneKey));
  return {
    items: rows.map((zone) => ({
      zoneId: zone.id,
      mapKey: zone.zoneKey,
      name: zone.name,
      privacy: "open",
      mode: zone.mode,
      accessCount: 0,
    })),
  };
}
