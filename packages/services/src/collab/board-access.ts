import { collabAccess } from "@xom/core/rules/collab-access";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { verifyAccessToken } from "#src/auth/access-tokens.ts";
import { findBoard } from "#src/collab/board-docs.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { currentMembers } from "#src/world/members.ts";

export async function authenticateBoardConnection(
  deps: Pick<Deps, "db" | "clock"> & { signer: Pick<Deps["signer"], "verify"> },
  input: { token: string; documentName: string },
) {
  const userId = await verifyAccessToken(deps, input.token);
  const board = await findBoard(deps, input.documentName);
  if (!board) throw notFound("Không tìm thấy bảng trắng.");
  const role = (await currentMembers(deps, board.spaceId, [userId])).get(userId);
  if (!role) throw forbidden("Bạn không phải thành viên của xóm này.");
  const [user] = await deps.db
    .select({ name: schema.users.displayName, guestExpiresAt: schema.users.guestExpiresAt })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user) throw forbidden("Bạn không phải thành viên của xóm này.");
  return {
    userId,
    name: user.name,
    spaceId: board.spaceId,
    access: collabAccess(role),
    guestExpiresAt: user.guestExpiresAt?.getTime() ?? null,
  };
}
