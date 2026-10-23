/** Đóng connection của người bị mời ra, bị cấm hoặc rời xóm ngay khi API phát BusEvent `member.left`. Spec: spec/01 §4.11, spec/04-realtime.md §13. */
import type { BusEvent } from "@xom/protocol/bus";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { Logger } from "./logger.ts";
import type { SpaceRuntimes } from "./space-runtime.ts";

/** Hằng số: tên nhóm đọc EventBus của world là `world:<tên instance>`; mỗi instance một nhóm riêng để MỌI instance đều nhận mọi event (trong cùng nhóm các consumer chia nhau event). */
export const WORLD_GROUP_PREFIX = "world";

/** Hằng số: event `member.left` cũ hơn bấy nhiêu mili-giây bị bỏ qua. Nhóm mới đọc từ đầu stream nên instance mới khởi động sẽ thấy lại event cũ; người đã được mời vào lại không được bị đuổi nhầm. Vòng kiểm tra `MEMBERSHIP_RECHECK_MS` đỡ phần event bị bỏ. */
export const MEMBER_LEFT_MAX_AGE_MS = 60_000;

/** Lý do đóng `connection:closing` ứng với `reason` của `member.left` (spec/04 dòng 59: `removed`, `banned`, `normal`). */
export const CLOSE_REASON_FOR_LEFT: Record<"left" | "removed" | "banned", CloseReason> = {
  left: "normal",
  removed: "removed",
  banned: "banned",
};

/** Những thứ {@link createMemberEviction} cần từ world. */
export interface MemberEvictionDeps {
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
  /** Mọi connection đang mở của world. */
  connections: () => Iterable<Conn>;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
}

/**
 * Cho avatar của `conn` rời xóm rồi đóng connection (`retryable: false`). Dùng chung cho BusEvent `member.left`
 * và vòng kiểm tra thành viên. Connection chưa vào xóm thì chỉ đóng.
 */
export function evictConn(
  { runtimes, now, closeConn }: Pick<MemberEvictionDeps, "runtimes" | "now" | "closeConn">,
  conn: Conn,
  reason: CloseReason,
) {
  if (isDead(conn)) return;
  const rt = conn.runtime;
  if (rt && rt.conns.get(conn.userId) === conn) {
    conn.leftExplicitly = true;
    const t = now();
    runtimes.emit(rt, rt.sim.leave(conn.userId, t), t);
    rt.conns.delete(conn.userId);
  }
  closeConn(conn, reason, false);
}

/** Dựng bộ xử lý `member.left`; trả hàm nhận BusEvent bất kỳ. Không bao giờ ném lỗi (event hỏng chỉ được log), và nhận trùng event vẫn an toàn. */
export function createMemberEviction(deps: MemberEvictionDeps) {
  const { log, now, connections } = deps;
  return (event: BusEvent): void => {
    try {
      if (event.type !== "member.left") return;
      const { spaceId, busEventId } = event;
      const { userId, reason } = event.data;
      if (!spaceId || !userId) {
        log.warn(`ignored member.left ${busEventId}: missing spaceId or userId`);
        return;
      }
      const age = now() - event.t;
      if (age > MEMBER_LEFT_MAX_AGE_MS) {
        log.info(`ignored stale member.left ${busEventId} (${age} ms old)`);
        return;
      }
      const closeReason = CLOSE_REASON_FOR_LEFT[reason];
      if (!closeReason) {
        log.warn(`ignored member.left ${busEventId}: unknown reason`);
        return;
      }
      for (const conn of [...connections()]) {
        if (conn.userId === userId && conn.spaceId === spaceId) evictConn(deps, conn, closeReason);
      }
    } catch (err) {
      log.error("member.left handling failed", err);
    }
  };
}
