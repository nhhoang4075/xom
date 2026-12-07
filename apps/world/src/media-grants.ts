import type { Clock } from "@xom/core/ports/clock";
import type { MediaProvider } from "@xom/core/ports/media";
import type { Outgoing } from "@xom/core/sim";
import type { MediaGrant, ServerMessage } from "@xom/protocol";
import { type MediaGrantInput, type QueuedFact, signMediaGrant } from "@xom/services";
import { type Conn, isDead } from "./connection.ts";
import type { Logger } from "./logger.ts";
import type { MediaRemovals } from "./media-removals.ts";
import type { SpaceRuntime } from "./space-registry.ts";

export interface MediaGrantsDeps {
  clock: Clock;
  media: MediaProvider;
  log: Logger;
  sendTo: (conn: Conn, msg: ServerMessage) => void;
  removals: MediaRemovals;
}

export type RenewResult = "ok" | "forbidden" | "failed";

const ROOM_PATTERN = /^(space|zone)-(.+)$/;

const toMessage = (grant: MediaGrant, zoneId: string | null): ServerMessage => ({
  type: "media:granted",
  mediaRoom: grant.mediaRoom,
  zoneId,
  url: grant.url,
  token: grant.token,
  expiresAt: Date.parse(grant.expiresAt),
  canPublish: grant.canPublish,
});

export function createMediaGrants({ clock, media, log, sendTo, removals }: MediaGrantsDeps) {
  const signingDeps = { clock, media };

  const deliver = async (
    input: MediaGrantInput,
    zoneId: string | null,
    conn: Conn,
    check: () => RenewResult,
  ): Promise<RenewResult> => {
    const held = await removals.hold(input.userId, input.mediaRoom);
    try {
      const grant = await signMediaGrant(signingDeps, input);
      const result = check();
      if (result === "ok" && !held.superseded()) {
        held.granted();
        sendTo(conn, toMessage(grant, zoneId));
      }
      return result;
    } finally {
      held.release();
    }
  };

  const isGone = (rt: SpaceRuntime, conn: Conn) => isDead(conn) || rt.conns.get(conn.userId) !== conn;

  const grantSpace = async (rt: SpaceRuntime, conn: Conn): Promise<RenewResult> => {
    const avatar = rt.sim.avatarOf(conn.userId);
    if (!avatar) return "forbidden";
    const input: MediaGrantInput = {
      mediaRoom: `space-${rt.spaceId}`,
      userId: conn.userId,
      displayName: avatar.displayName,
      zoneMode: null,
      onStage: false,
    };
    return deliver(input, null, conn, () => (isGone(rt, conn) ? "failed" : "ok"));
  };

  const grantZone = async (rt: SpaceRuntime, conn: Conn, zoneId: string): Promise<RenewResult> => {
    const avatar = rt.sim.avatarOf(conn.userId);
    const zone = rt.sim.zoneState(zoneId);
    if (!avatar || !zone || !rt.sim.occupantsOf(zoneId).includes(conn.userId)) return "forbidden";
    // TODO(spec/04 §8): nothing records who is on a stage yet, so a stage zone never grants canPublish here
    const input: MediaGrantInput = {
      mediaRoom: `zone-${zoneId}`,
      userId: conn.userId,
      displayName: avatar.displayName,
      zoneMode: zone.mode,
      onStage: false,
    };
    return deliver(input, zoneId, conn, () => {
      if (isGone(rt, conn)) return "failed";
      return rt.sim.occupantsOf(zoneId).includes(conn.userId) ? "ok" : "forbidden";
    });
  };

  const grantAsync = (task: Promise<RenewResult>, what: string) =>
    void task.catch((err) => log.error(`media grant failed: ${what}`, err));

  const notify = (rt: SpaceRuntime, outgoing: Outgoing[]) => {
    for (const o of outgoing) {
      const m = o.message;
      if (m.type === "space:snapshot" && o.to.kind === "users") {
        const conn = rt.conns.get(o.to.userIds[0] ?? "");
        if (conn) grantAsync(grantSpace(rt, conn), `space ${rt.spaceId}`);
      } else if (m.type === "zone:entered" && o.to.kind === "users") {
        const conn = rt.conns.get(m.userId);
        if (conn) grantAsync(grantZone(rt, conn, m.zoneId), `zone ${m.zoneId}`);
      } else if (m.type === "zone:left") {
        const conn = rt.conns.get(m.userId);
        const mediaRoom = `zone-${m.zoneId}`;
        if (conn) sendTo(conn, { type: "media:revoked", mediaRoom, reason: "left_zone", t: m.t });
        removals.remove({ mediaRoom, userId: m.userId, lostAccessAtMs: m.t });
      }
    }
  };

  const renew = async (rt: SpaceRuntime, conn: Conn, mediaRoom: string): Promise<RenewResult> => {
    const match = ROOM_PATTERN.exec(mediaRoom);
    if (!match) return "forbidden";
    const [, kind, id] = match;
    try {
      if (kind === "space") return id === rt.spaceId ? await grantSpace(rt, conn) : "forbidden";
      return await grantZone(rt, conn, id ?? "");
    } catch (err) {
      log.error(`media renew failed: ${mediaRoom}`, err);
      return "failed";
    }
  };

  const revokeMembership = (spaceId: string, userId: string, zoneId: string | null) => {
    const lostAccessAtMs = clock.now().getTime();
    removals.remove({ mediaRoom: `space-${spaceId}`, userId, lostAccessAtMs });
    if (zoneId) removals.remove({ mediaRoom: `zone-${zoneId}`, userId, lostAccessAtMs });
  };

  const revokeAfterVisitClosed = (
    written: readonly QueuedFact[],
    isInZone: (spaceId: string, zoneId: string, userId: string) => boolean,
  ) => {
    const lostAccessAtMs = clock.now().getTime();
    for (const { spaceId, fact } of written) {
      if (fact.kind !== "zone_left" || isInZone(spaceId, fact.zoneId, fact.userId)) continue;
      removals.remove({ mediaRoom: `zone-${fact.zoneId}`, userId: fact.userId, lostAccessAtMs });
    }
  };

  return { notify, renew, revokeMembership, revokeAfterVisitClosed };
}

export type MediaGrants = ReturnType<typeof createMediaGrants>;
