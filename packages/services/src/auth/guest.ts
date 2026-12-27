import { guestExpirationAt } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { AuthResult, GuestEntryRequest } from "@xom/protocol";
import { and, count, eq, isNull } from "drizzle-orm";
import { authResult } from "#src/auth/access-tokens.ts";
import { createSession, type IssuedSession } from "#src/auth/refresh-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { maxMembersOf } from "#src/spaces/templates.ts";
import type { UserRow } from "#src/users/profile.ts";

const { spaceMembers, spaces, users } = schema;

export interface GuestEntryOutcome {
  user: UserRow;
  session: IssuedSession;
  auth: AuthResult;
}

export async function enterAsGuest(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
  input: GuestEntryRequest,
  userAgent?: string | null,
): Promise<GuestEntryOutcome> {
  const userId = deps.ids.uuid();
  const handle = `guest_${userId.replaceAll("-", "").slice(-20)}`;
  const user = await deps.db.transaction(async (tx) => {
    const [space] = await tx
      .select()
      .from(spaces)
      .where(and(eq(spaces.id, input.spaceId), isNull(spaces.deletedAt)))
      .for("update");
    if (space?.visibility !== "public") throw notFound("Không tìm thấy xóm công khai.");
    if (space.joinPolicy === "approval")
      throw new AppError("forbidden", "Xóm này cần được duyệt. Hãy gửi yêu cầu tham gia.");

    const [members] = await tx
      .select({ value: count() })
      .from(spaceMembers)
      .where(eq(spaceMembers.spaceId, space.id));
    if ((members?.value ?? 0) >= maxMembersOf(space.templateKey))
      throw new AppError("quota_exceeded", "Xóm đã đủ số thành viên tối đa.");

    const createdAt = deps.clock.now();
    const [newUser] = await tx
      .insert(users)
      .values({
        id: userId,
        handle,
        email: null,
        displayName: "Khách",
        look: {},
        guestExpiresAt: guestExpirationAt(createdAt),
        createdAt,
        updatedAt: createdAt,
      })
      .returning();
    if (!newUser) throw new Error("guest User insert failed");
    await tx.insert(spaceMembers).values({ spaceId: space.id, userId, role: "guest" });
    return newUser;
  });
  const session = await createSession(deps, user.id, { userAgent });
  return { user, session, auth: await authResult(deps, user) };
}
