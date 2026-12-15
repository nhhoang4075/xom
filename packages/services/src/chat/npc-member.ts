import { type DbOrTx, schema } from "@xom/db";
import { and, eq, isNull, ne } from "drizzle-orm";
import { forbidden } from "#src/shared/errors.ts";

const { spaces, spaceMembers } = schema;
export async function requireNpcMember(
  db: DbOrTx,
  spaceId: string,
  userId: string,
  lock: "share" | "no key update" = "share",
) {
  const [space] = await db
    .select({
      timezone: spaces.timezone,
      pendingTimezone: spaces.pendingTimezone,
      timezoneChangedAt: spaces.timezoneChangedAt,
      timezoneEffectiveAt: spaces.timezoneEffectiveAt,
    })
    .from(spaces)
    .innerJoin(spaceMembers, eq(spaces.id, spaceMembers.spaceId))
    .where(
      and(
        eq(spaces.id, spaceId),
        isNull(spaces.deletedAt),
        eq(spaceMembers.userId, userId),
        ne(spaceMembers.role, "guest"),
      ),
    )
    .for(lock, { of: spaceMembers });
  if (!space) throw forbidden();
  return space;
}
