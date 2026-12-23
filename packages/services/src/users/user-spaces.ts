import { schema } from "@xom/db";
import type { CursorQuery, ListUserSpacesResponse } from "@xom/protocol";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { requireProfileUser } from "./profile.ts";

const { spaceBans, spaceMembers, spaces } = schema;

export async function listUserSpaces(
  deps: Pick<Deps, "db" | "config">,
  userId: string,
  { limit, cursor }: z.output<typeof CursorQuery>,
): Promise<ListUserSpacesResponse> {
  await requireProfileUser(deps, userId);
  const after = cursor ? await decodeCursor(deps.config.cursorSecret, "userSpaces", cursor) : null;
  const rows = await deps.db
    .select({
      space: { spaceId: spaces.id, name: spaces.name, photoKey: spaces.photoKey },
      joinedAtRaw: sql<string>`${spaceMembers.createdAt}::text`,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .leftJoin(
      spaceBans,
      and(eq(spaceBans.spaceId, spaceMembers.spaceId), eq(spaceBans.userId, spaceMembers.userId)),
    )
    .where(
      and(
        eq(spaceMembers.userId, userId),
        isNull(spaceBans.userId),
        isNull(spaces.deletedAt),
        ne(spaces.visibility, "private"),
        after
          ? sql`(${spaceMembers.createdAt}, ${spaces.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(spaceMembers.createdAt), desc(spaces.id))
    .limit(limit + 1);

  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map(({ space }) => space),
    nextCursor:
      rows.length > limit && last
        ? await encodeCursor(deps.config.cursorSecret, "userSpaces", {
            sortKey: last.joinedAtRaw,
            id: last.space.spaceId,
          })
        : null,
  };
}
