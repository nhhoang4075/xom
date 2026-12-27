import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "#src/client.ts";
import { spaceMembers, spaces } from "#src/schema/index.ts";

export async function listMemberSpaceIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ spaceId: spaceMembers.spaceId })
    .from(spaceMembers)
    .innerJoin(spaces, and(eq(spaces.id, spaceMembers.spaceId), isNull(spaces.deletedAt)))
    .where(eq(spaceMembers.userId, userId));
  return rows.map((row) => row.spaceId);
}
