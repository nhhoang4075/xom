import type { Db } from "@xom/db";
import { currentMembers } from "@xom/services";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { Logger } from "./logger.ts";
import { evictConn, type MemberEvictionDeps, revokeMemberMedia } from "./member-eviction.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export const MEMBERSHIP_RECHECK_MS = 30_000;

export interface MembershipDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
  removePresence: MemberEvictionDeps["removePresence"];
  revokeMedia: MemberEvictionDeps["revokeMedia"];
}

export function createMembershipCheck({
  db,
  log,
  now,
  runtimes,
  closeConn,
  removePresence,
  revokeMedia,
}: MembershipDeps) {
  let lastCheck = 0;
  let running = false;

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
            evictConn({ runtimes, now, closeConn, removePresence }, conn, "removed");
            revokeMemberMedia({ runtimes, revokeMedia }, rt.spaceId, userId);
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

  const tick = (at: number) => {
    if (at - lastCheck >= MEMBERSHIP_RECHECK_MS) {
      lastCheck = at;
      void recheck();
    }
  };

  return { recheck, tick };
}
