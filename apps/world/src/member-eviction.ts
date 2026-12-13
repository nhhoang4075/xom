import type { BusEvent } from "@xom/protocol/bus";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { Logger } from "./logger.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export const WORLD_GROUP_PREFIX = "world";

export const MEMBER_LEFT_MAX_AGE_MS = 60_000;

export const CLOSE_REASON_FOR_LEFT: Record<"left" | "removed" | "banned", CloseReason> = {
  left: "normal",
  removed: "removed",
  banned: "banned",
};

export interface MemberEvictionDeps {
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
  connections: () => Iterable<Conn>;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
  removePresence: (conn: Conn) => void;
  revokeMedia: (spaceId: string, userId: string, zoneId: string | null) => void;
}

export function evictConn(
  {
    runtimes,
    now,
    closeConn,
    removePresence,
  }: Pick<MemberEvictionDeps, "runtimes" | "now" | "closeConn" | "removePresence">,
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
    removePresence(conn);
  }
  closeConn(conn, reason, false);
}

export function revokeMemberMedia(
  { runtimes, revokeMedia }: Pick<MemberEvictionDeps, "runtimes" | "revokeMedia">,
  spaceId: string,
  userId: string,
) {
  const zoneId = runtimes.ready.get(spaceId)?.sim.avatarOf(userId)?.zoneId ?? null;
  revokeMedia(spaceId, userId, zoneId);
}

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
      revokeMemberMedia(deps, spaceId, userId);
    } catch (err) {
      log.error("member.left handling failed", err);
    }
  };
}
