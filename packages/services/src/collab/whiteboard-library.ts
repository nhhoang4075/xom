import { collabAccess } from "@xom/core/rules/collab-access";
import { schema } from "@xom/db";
import type { UpdateWhiteboardLibraryRequest, WhiteboardLibrary } from "@xom/protocol";
import { and, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { conflict, forbidden } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { whiteboardLibraries } = schema;

type LibraryRow = typeof whiteboardLibraries.$inferSelect;

function toLibrary(row: Pick<LibraryRow, "items" | "version" | "updatedAt">): WhiteboardLibrary {
  return { items: row.items, version: row.version, updatedAt: row.updatedAt.toISOString() };
}

export async function getWhiteboardLibrary(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
): Promise<WhiteboardLibrary> {
  await requireMember(deps, spaceId, actorId);
  const [row] = await deps.db
    .select()
    .from(whiteboardLibraries)
    .where(eq(whiteboardLibraries.spaceId, spaceId))
    .limit(1);
  return row ? toLibrary(row) : { items: [], version: 0, updatedAt: null };
}

export async function updateWhiteboardLibrary(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  spaceId: string,
  input: UpdateWhiteboardLibraryRequest,
): Promise<WhiteboardLibrary> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (collabAccess(role) !== "edit") throw forbidden("Khách chỉ được xem thư viện hình của bảng trắng.");
  const now = deps.clock.now();
  const [row] =
    input.baseVersion === 0
      ? await deps.db
          .insert(whiteboardLibraries)
          .values({ spaceId, items: input.items, version: 1, updatedBy: actorId, updatedAt: now })
          .onConflictDoNothing()
          .returning()
      : await deps.db
          .update(whiteboardLibraries)
          .set({ items: input.items, version: input.baseVersion + 1, updatedBy: actorId, updatedAt: now })
          .where(
            and(eq(whiteboardLibraries.spaceId, spaceId), eq(whiteboardLibraries.version, input.baseVersion)),
          )
          .returning();
  if (!row) throw conflict("Thư viện hình đã được người khác thay đổi. Hãy tải lại rồi thử lại.");
  return toLibrary(row);
}
