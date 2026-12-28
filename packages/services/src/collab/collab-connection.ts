import { collabAccess } from "@xom/core/rules/collab-access";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { verifyAccessToken } from "#src/auth/access-tokens.ts";
import { getVisibleMeetupRow } from "#src/calendar/meetups.ts";
import { findCollabDoc } from "#src/collab/collab-docs.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { currentMembers } from "#src/world/members.ts";

export async function authenticateCollabConnection(
  deps: Pick<Deps, "db" | "clock"> & { signer: Pick<Deps["signer"], "verify"> },
  input: { token: string; documentName: string },
) {
  const userId = await verifyAccessToken(deps, input.token);
  const doc = await findCollabDoc(deps, input.documentName);
  if (!doc) throw notFound("Không tìm thấy bảng trắng hoặc ghi chú.");
  const role = (await currentMembers(deps, doc.spaceId, [userId])).get(userId);
  if (!role) throw forbidden("Bạn không phải thành viên của xóm này.");
  if (doc.meetupId) await getVisibleMeetupRow(deps, userId, doc.meetupId);
  const [user] = await deps.db
    .select({ name: schema.users.displayName })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user) throw forbidden("Bạn không phải thành viên của xóm này.");
  return { userId, name: user.name, spaceId: doc.spaceId, access: collabAccess(role) };
}
