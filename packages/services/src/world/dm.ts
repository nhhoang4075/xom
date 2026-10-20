/** Kiểm tra quyền nhắn tin riêng cho world: nạp dữ kiện từ DB, luật nằm ở `@xom/core/rules`. */
import { DEFAULT_DM_AUDIENCE, decideDm } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Deps } from "#src/shared/deps.ts";

const { users, spaceMembers, userSettings, follows } = schema;

/**
 * Kết quả {@link checkDm}.
 * - `ok`: gửi được
 * - `forbidden`: người nhận chặn theo cài đặt riêng tư
 * - `not_found`: người nhận không tồn tại hoặc đã xoá
 */
export type DmVerdict = "ok" | "forbidden" | "not_found";

/**
 * Kiểm tra người gửi có được nhắn tin riêng (`dm`) cho người nhận không, theo `UserSettings.privacy.dmFrom` của người nhận (spec/04 §9).
 * Mặc định `shared_spaces` (chung ít nhất một xóm); `everyone` cho tất cả; `following` khi người nhận theo dõi người gửi. Chỉ chạy truy vấn mà giá trị `dmFrom` cần.
 */
export async function checkDm(
  deps: Pick<Deps, "db">,
  senderId: string,
  recipientId: string,
): Promise<DmVerdict> {
  const { db } = deps;
  const [r] = await db
    .select({ deletedAt: users.deletedAt, settings: userSettings.settings })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, recipientId))
    .limit(1);
  if (!r || r.deletedAt) return "not_found";
  const dmFrom =
    (r.settings as { privacy?: { dmFrom?: string } } | null)?.privacy?.dmFrom ?? DEFAULT_DM_AUDIENCE;
  let sharesSpace = false;
  let recipientFollowsSender = false;
  if (dmFrom === "shared_spaces") {
    const mine = alias(spaceMembers, "mine");
    const rows = await db
      .select({ spaceId: mine.spaceId })
      .from(mine)
      .innerJoin(spaceMembers, eq(spaceMembers.spaceId, mine.spaceId))
      .where(and(eq(mine.userId, senderId), eq(spaceMembers.userId, recipientId)))
      .limit(1);
    sharesSpace = rows.length > 0;
  } else if (dmFrom === "following") {
    const rows = await db
      .select({ id: follows.id })
      .from(follows)
      .where(
        and(
          eq(follows.followerId, recipientId),
          eq(follows.targetKind, "user"),
          eq(follows.targetUserId, senderId),
        ),
      )
      .limit(1);
    recipientFollowsSender = rows.length > 0;
  }
  return decideDm({ dmFrom, sharesSpace, recipientFollowsSender });
}
