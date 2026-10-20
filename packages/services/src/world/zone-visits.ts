/** Bảng `zone_visits` (world là bên ghi duy nhất, spec/03 §5). */
import { schema } from "@xom/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { zoneVisits } = schema;

/** Phần của `Db` hoặc transaction mà các hàm ghi cần. */
type Writer = Pick<Deps["db"], "insert" | "update">;

/**
 * Lúc khởi động: đóng mọi `zone_visits` còn mở do world sập lần trước (spec/06 "World khởi động lại"); trả số dòng đã đóng.
 * `left_at` = `last_seen_at` (lần world cập nhật cuối, xem {@link touchOpenZoneVisits}), không nhỏ hơn `entered_at`.
 * TODO(spec/06): spec nói "của space nó phụ trách"; hiện chỉ có một process world cho mọi xóm nên đóng hết, chờ khi có world chia xóm.
 * TODO: đóng cả `focus_sessions` (`end_reason = 'disconnected'`) khi world quản lý phiên tập trung.
 */
export async function closeStaleZoneVisits(deps: Pick<Deps, "db">): Promise<number> {
  const rows = await deps.db
    .update(zoneVisits)
    .set({ leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${zoneVisits.lastSeenAt})` })
    .where(isNull(zoneVisits.leftAt))
    .returning({ id: zoneVisits.id });
  return rows.length;
}

/** Mở một lượt vào zone lúc `at`: trước đó đóng mọi lượt còn mở của (user, xóm) vì chỉ được có tối đa một. */
export async function openZoneVisit(
  db: Writer,
  v: { id: string; spaceId: string; zoneId: string; userId: string; at: Date },
): Promise<void> {
  await db
    .update(zoneVisits)
    .set({ leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${v.at.toISOString()}::timestamptz)` })
    .where(
      and(eq(zoneVisits.userId, v.userId), eq(zoneVisits.spaceId, v.spaceId), isNull(zoneVisits.leftAt)),
    );
  await db.insert(zoneVisits).values({
    id: v.id,
    spaceId: v.spaceId,
    zoneId: v.zoneId,
    userId: v.userId,
    enteredAt: v.at,
    lastSeenAt: v.at,
  });
}

/** Đặt `last_seen_at = at` cho mọi lượt còn mở của các xóm `spaceIds` trong MỘT câu lệnh; trả số dòng đã cập nhật. Không bao giờ lùi `last_seen_at`. */
export async function touchOpenZoneVisits(
  deps: Pick<Deps, "db">,
  v: { spaceIds: readonly string[]; at: Date },
): Promise<number> {
  if (v.spaceIds.length === 0) return 0;
  const rows = await deps.db
    .update(zoneVisits)
    .set({ lastSeenAt: sql`GREATEST(${zoneVisits.lastSeenAt}, ${v.at.toISOString()}::timestamptz)` })
    .where(and(inArray(zoneVisits.spaceId, [...v.spaceIds]), isNull(zoneVisits.leftAt)))
    .returning({ id: zoneVisits.id });
  return rows.length;
}

/** Đóng lượt vào zone còn mở của (user, xóm, zone) lúc `at` (không sớm hơn `entered_at`). */
export async function closeZoneVisit(
  db: Writer,
  v: { spaceId: string; zoneId: string; userId: string; at: Date },
): Promise<void> {
  await db
    .update(zoneVisits)
    .set({ leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${v.at.toISOString()}::timestamptz)` })
    .where(
      and(
        eq(zoneVisits.userId, v.userId),
        eq(zoneVisits.spaceId, v.spaceId),
        eq(zoneVisits.zoneId, v.zoneId),
        isNull(zoneVisits.leftAt),
      ),
    );
}
