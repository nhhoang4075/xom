/** Kiểm tra lại định kỳ người đang kết nối còn là thành viên chưa bị cấm không. Spec: spec/04-realtime.md §2. */
import type { Db } from "@xom/db";
import { currentMembers } from "@xom/services";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { Logger } from "./logger.ts";
import { evictConn } from "./member-eviction.ts";
import type { SpaceRuntimes } from "./space-runtime.ts";

/** Hằng số: chu kỳ (ms) kiểm tra lại người đang kết nối còn là thành viên, chưa bị cấm không (lưới an toàn bên cạnh BusEvent `member.left`, xem `member-eviction.ts`; event bị mất thì tối đa sau chu kỳ này người đó vẫn bị mời ra). */
export const MEMBERSHIP_RECHECK_MS = 30_000;

/** Những thứ {@link createMembershipCheck} cần từ world. */
export interface MembershipDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
}

/** Dựng bộ kiểm tra thành viên; `recheck` chạy ngay, `tick` chỉ chạy khi đã qua `MEMBERSHIP_RECHECK_MS`. */
export function createMembershipCheck({ db, log, now, runtimes, closeConn }: MembershipDeps) {
  let lastCheck = 0;
  let running = false;

  /**
   * Mời ra connection của người đã bị xoá khỏi xóm hoặc bị cấm (`removed`), và chuyển thay đổi vai trò vào `SpaceSim.setRole` (nó cũng đưa người ra khỏi zone không còn được vào).
   * Chạy ngoài tick, tick không bao giờ chờ nó; chỉ một lượt chạy tại một thời điểm.
   */
  const recheck = async () => {
    if (running) return;
    running = true;
    try {
      for (const rt of [...runtimes.ready.values()]) {
        const userIds = [...rt.conns.keys()];
        const roles = await currentMembers({ db }, rt.spaceId, userIds);
        for (const userId of userIds) {
          const conn = rt.conns.get(userId);
          if (!conn || isDead(conn)) continue;
          const role = roles.get(userId);
          const t = now();
          if (!role) {
            evictConn({ runtimes, now, closeConn }, conn, "removed");
          } else if (role !== conn.role) {
            conn.role = role;
            runtimes.emit(rt, rt.sim.setRole(userId, role, t), t);
          }
        }
      }
    } catch (err) {
      log.error("membership recheck failed", err);
    } finally {
      running = false;
    }
  };

  /** Gọi mỗi tick: kích hoạt {@link recheck} (không chờ) khi đã qua `MEMBERSHIP_RECHECK_MS` kể từ lần trước. */
  const tick = (at: number) => {
    if (at - lastCheck >= MEMBERSHIP_RECHECK_MS) {
      lastCheck = at;
      void recheck();
    }
  };

  return { recheck, tick };
}
