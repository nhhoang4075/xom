import type { MediaProvider } from "@xom/core/ports/media";
import { canMuteMember } from "@xom/core/rules";
import { coffeeRadioDrawnReach, coffeeRadioReaches } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { ClientMessage, ServerMessage } from "@xom/protocol";
import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import {
  AppError,
  canAttachChatImages,
  checkDm,
  currentMembers,
  loadLiveMeetupsHostedBy,
  loadMemberProfile,
  loadMentionMembers,
  loadPlacedSpaceItems,
  loadRecorderItem,
  loadZoneSettings,
  readSpaceLevel,
  setCoffeeRadio,
  storePrivateChatMessage,
} from "@xom/services";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { DedupCache } from "./dedup.ts";
import type { Logger } from "./logger.ts";
import { createMapPingHandler } from "./map-ping.ts";
import type { MediaGrants } from "./media-grants.ts";
import type { PresenceWriter } from "./presence-writer.ts";
import type { SpaceRuntime, SpaceRuntimes } from "./space-registry.ts";

const UNIMPLEMENTED = new Set<string>(["thanks:send"]);

type RejectCode = Extract<ServerMessage, { type: "message:rejected" }>["code"];

export interface MessageHandlerDeps {
  db: Db;
  log: Logger;
  now: () => number;
  dedup: DedupCache;
  runtimes: SpaceRuntimes;
  mediaGrants: MediaGrants;
  media: MediaProvider;
  presenceWriter: PresenceWriter;
  recorderEnabled?: boolean;
  sendTo: (conn: Conn, msg: ServerMessage) => void;
  reject: (
    conn: Conn,
    refType: string,
    code: RejectCode,
    extra?: { clientMsgId?: string; detail?: string; retryAfterMs?: number },
  ) => void;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
}

export function createMessageHandler({
  db,
  log,
  now,
  dedup,
  runtimes,
  mediaGrants,
  media,
  presenceWriter,
  recorderEnabled = false,
  sendTo,
  reject,
  closeConn,
}: MessageHandlerDeps) {
  const focusStartedByConnection = new WeakMap<Conn, string>();
  const mapPing = createMapPingHandler(sendTo, reject);

  const join = async (conn: Conn, msg: Extract<ClientMessage, { type: "space:join" }>) => {
    if (conn.state !== "await_join") return reject(conn, msg.type, "conflict", { detail: "already joined" });
    if (msg.protocolVersion !== PROTOCOL_VERSION) {
      reject(conn, msg.type, "protocol_mismatch");
      return closeConn(conn, "protocol_mismatch", false);
    }
    if (msg.spaceId !== conn.spaceId) {
      reject(conn, msg.type, "forbidden", { detail: "spaceId does not match the token" });
      return closeConn(conn, "unauthenticated", false);
    }
    conn.state = "joining";
    let rt: SpaceRuntime | undefined;
    try {
      rt = await runtimes.runtimeFor(conn.spaceId);
      rt.pendingJoins++;
      const [profile, level, spaceItems] = await Promise.all([
        loadMemberProfile({ db }, conn.spaceId, conn.userId, conn.role),
        readSpaceLevel({ db }, conn.spaceId),
        loadPlacedSpaceItems({ db }, conn.spaceId),
      ]);
      if (isDead(conn)) return;
      if (!profile) {
        reject(conn, msg.type, "unauthenticated");
        return closeConn(conn, "unauthenticated", false);
      }
      const t = now();
      runtimes.emit(rt, rt.sim.syncItems(spaceItems, t), t);
      conn.spaceLevel = level;
      const prev = rt.conns.get(conn.userId);
      if (prev && prev !== conn) {
        rt.conns.delete(conn.userId);
        closeConn(prev, "replaced", false);
      }
      rt.conns.set(conn.userId, conn);
      rt.known.add(conn.userId);
      rt.emptySince = null;
      conn.runtime = rt;
      conn.state = "joined";
      runtimes.emit(rt, rt.sim.join(profile, t), t);
      for (const resident of rt.residents.values()) sendTo(conn, resident.state());
      sendTo(conn, { type: "table_tennis:tables_changed", tableKeys: rt.spectators.liveTableKeys() });
      await presenceWriter.connected(conn, t);
    } catch (err) {
      log.error("join failed", err);
      reject(conn, msg.type, "internal");
      closeConn(conn, "server_restart", true, 5_000);
    } finally {
      if (rt) rt.pendingJoins--;
    }
  };

  const handleJoined = async (conn: Conn, rt: SpaceRuntime, msg: ClientMessage) => {
    if (msg.type === "npc:request") {
      const resident = rt.residents.get(msg.npcKey ?? "may");
      if (!resident || conn.role === "guest")
        return reject(conn, msg.type, "forbidden", { clientMsgId: msg.requestId });
      resident.request(conn, msg, sendTo);
      return;
    }
    if (msg.type === "map_ping:send") return mapPing.handle(conn, rt, msg, now());
    if (msg.type === "table_tennis:unwatch") return rt.spectators.stop(conn, msg.tableKey);
    if (msg.type === "table_tennis:watch") {
      const members = await currentMembers({ db }, rt.spaceId, [conn.userId]);
      if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;
      if (!members.has(conn.userId)) {
        rt.spectators.stop(conn);
        return reject(conn, msg.type, "forbidden");
      }
      for (const other of runtimes.ready.values()) {
        if (other.sim.hasTableTennisSeat(conn.userId)) return reject(conn, msg.type, "conflict");
      }
      const error = rt.spectators.watch(conn, msg.tableKey);
      if (error) reject(conn, msg.type, error);
      return;
    }
    if (msg.type.startsWith("table_tennis:") && rt.spectators.has(conn)) return;
    if (msg.type === "table_tennis:join") {
      for (const other of runtimes.ready.values()) {
        const peer = other.conns.get(conn.userId);
        if (
          other !== rt &&
          (other.sim.hasTableTennisSeat(conn.userId) || (peer && other.spectators.has(peer)))
        )
          return reject(conn, msg.type, "conflict");
      }
    }
    const clientMsgId = "clientMsgId" in msg ? msg.clientMsgId : undefined;
    if (UNIMPLEMENTED.has(msg.type))
      return reject(conn, msg.type, "unavailable", { clientMsgId, detail: "not implemented yet" });
    if (clientMsgId !== undefined) {
      const prior = dedup.get(conn.userId, clientMsgId, now());
      if (prior) return sendTo(conn, prior);
    }
    if (msg.type === "item:set_state") {
      const ref = { clientMsgId: msg.clientMsgId };
      const desired = msg.state;
      if (desired.function !== "radio") return reject(conn, msg.type, "unavailable", ref);
      const update = async () => {
        if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;
        const prior = dedup.get(conn.userId, msg.clientMsgId, now());
        if (prior) return sendTo(conn, prior);
        const item = rt.sim.itemOf(msg.spaceItemId);
        if (!item) return reject(conn, msg.type, "not_found", ref);
        const avatar = rt.sim.avatarOf(conn.userId);
        if (!avatar || conn.role === "guest" || !coffeeRadioReaches(item, avatar, coffeeRadioDrawnReach()))
          return reject(conn, msg.type, "forbidden", ref);
        if (msg.radioControl?.action === "seek" && conn.role !== "owner" && conn.role !== "admin")
          return reject(conn, msg.type, "forbidden", ref);
        const saved = await setCoffeeRadio({ db }, conn.spaceId, msg.spaceItemId, desired.playing, now, {
          actorId: conn.userId,
          control: msg.radioControl,
          revision: desired.playlistRevision,
          startedAt: desired.startedAt,
        });
        if (!saved) return reject(conn, msg.type, "forbidden", ref);
        item.state = saved.state;
        runtimes.emit(
          rt,
          {
            facts: [],
            out: [
              {
                to: { kind: "space" },
                message: {
                  type: "item:state_changed",
                  spaceItemId: msg.spaceItemId,
                  byUserId: conn.userId,
                  ...saved,
                },
              },
              {
                to: { kind: "users", userIds: [conn.userId] },
                message: {
                  type: "message:acked",
                  clientMsgId: msg.clientMsgId,
                  refId: msg.spaceItemId,
                  t: saved.t,
                },
              },
            ],
          },
          saved.t,
        );
      };
      await runtimes.writeRadio(rt, update).catch((error) => {
        log.error("Could not update the coffee radio", error);
        if (!isDead(conn)) reject(conn, msg.type, "internal", ref);
      });
      return;
    }
    if (msg.type === "chat:send") {
      if (msg.fileIds?.length) {
        if (msg.channel !== "space") return reject(conn, msg.type, "unavailable", { clientMsgId });
        if (!(await canAttachChatImages({ db }, conn.spaceId, conn.userId, msg.fileIds)))
          return reject(conn, msg.type, "forbidden", { clientMsgId });
        if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;
      }
      if (msg.channel === "dm" && msg.toUserId) {
        const verdict = await checkDm({ db }, conn.userId, msg.toUserId);
        if (verdict !== "ok")
          return reject(conn, msg.type, verdict === "not_found" ? "not_found" : "forbidden", { clientMsgId });
        if (isDead(conn)) return;
      }
      const members =
        msg.channel === "dm" ? new Map() : await loadMentionMembers({ db }, conn.spaceId, msg.mentions ?? []);
      const mentionZoneId =
        msg.channel === "zone" && msg.mentions?.length
          ? (rt.sim.avatarOf(conn.userId)?.zoneId ?? null)
          : null;
      const zoneSettings = mentionZoneId ? await loadZoneSettings({ db }, conn.spaceId, mentionZoneId) : null;
      if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;
      if (mentionZoneId && rt.sim.avatarOf(conn.userId)?.zoneId !== mentionZoneId)
        return reject(conn, msg.type, "not_in_zone", { clientMsgId });
      const t = now();
      const result = rt.sim.sendChat(conn.userId, msg, t, members, zoneSettings?.privacy);
      if (msg.chatImageIds?.length) {
        const outgoing = result.out.find((entry) => entry.message.type === "chat:message");
        if (outgoing?.message.type === "chat:message" && outgoing.to.kind === "users") {
          try {
            await storePrivateChatMessage(
              { db },
              conn.spaceId,
              outgoing.message.chatMessage,
              msg.chatImageIds,
              outgoing.to.userIds,
            );
          } catch (error) {
            if (!(error instanceof AppError)) throw error;
            return reject(conn, msg.type, error.code === "conflict" ? "conflict" : "forbidden", {
              clientMsgId,
            });
          }
        }
      }
      runtimes.emit(rt, result, t);
      return;
    }
    if (msg.type === "recorder:request") {
      if (!recorderEnabled)
        return reject(conn, msg.type, "unavailable", { clientMsgId, detail: "recorder is not configured" });
      const item = await loadRecorderItem(
        { db },
        {
          spaceId: conn.spaceId,
          spaceItemId: msg.spaceItemId,
          userId: conn.userId,
          at: new Date(now()),
        },
      );
      if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;
      const t = now();
      runtimes.emit(rt, rt.sim.requestRecording(conn.userId, msg, item, t), t);
      return;
    }
    if (msg.type === "media:renew") {
      const result = await mediaGrants.renew(rt, conn, msg.mediaRoom);
      if (result === "forbidden") return reject(conn, msg.type, "forbidden");
      if (result === "failed" && !isDead(conn)) return reject(conn, msg.type, "internal");
      return;
    }
    if (msg.type === "media:mute_member") {
      let target = rt.sim.avatarOf(msg.userId);
      let byRole = rt.sim.roleOf(conn.userId);
      let targetRole = rt.sim.roleOf(msg.userId);
      if (target?.human !== true || !byRole || !targetRole) return reject(conn, msg.type, "not_found");

      const t = now();
      let permitted = canMuteMember({
        byUserId: conn.userId,
        byRole,
        targetUserId: msg.userId,
        targetRole,
        targetZoneId: target.zoneId,
        liveMeetups: [],
        now: t,
      });
      if (!permitted) {
        let liveMeetups: Awaited<ReturnType<typeof loadLiveMeetupsHostedBy>>;
        try {
          liveMeetups = await loadLiveMeetupsHostedBy(
            { db },
            {
              spaceId: rt.spaceId,
              hostUserId: conn.userId,
              at: new Date(t),
            },
          );
        } catch (error) {
          log.error("Could not load live meetups for microphone mute", error);
          if (!isDead(conn)) reject(conn, msg.type, "internal");
          return;
        }
        if (isDead(conn) || rt.conns.get(conn.userId) !== conn) return;

        target = rt.sim.avatarOf(msg.userId);
        byRole = rt.sim.roleOf(conn.userId);
        targetRole = rt.sim.roleOf(msg.userId);
        if (target?.human !== true || !byRole || !targetRole) return reject(conn, msg.type, "not_found");
        permitted = canMuteMember({
          byUserId: conn.userId,
          byRole,
          targetUserId: msg.userId,
          targetRole,
          targetZoneId: target.zoneId,
          liveMeetups,
          now: now(),
        });
      }
      if (!permitted) return reject(conn, msg.type, "forbidden");

      const mediaRoom = target.zoneId === null ? `space-${rt.spaceId}` : `zone-${target.zoneId}`;
      try {
        await media.muteMicrophone({ mediaRoom, identity: msg.userId });
      } catch (error) {
        log.error("Could not mute microphone in media room", error);
        if (!isDead(conn)) reject(conn, msg.type, "internal");
        return;
      }

      const targetConn = rt.conns.get(msg.userId);
      if (targetConn && targetConn.state === "joined" && !isDead(targetConn))
        sendTo(targetConn, { type: "media:muted", byUserId: conn.userId });
      return;
    }
    const t = now();
    if (msg.type === "focus:start" && rt.sim.canStartFocus(conn.userId)) {
      const owner = [...runtimes.ready.values()].find(
        (candidate) => candidate !== rt && candidate.sim.hasActiveFocus(conn.userId),
      );
      if (owner) {
        runtimes.emit(owner, owner.sim.replaceFocus(conn.userId, t), t);
      }
    }
    if (
      ((msg.type === "rhythm:join" && rt.sim.canJoinRhythm(conn.userId)) ||
        (msg.type === "rhythm:start" && rt.sim.canStartRhythm(conn.userId))) &&
      !rt.sim.hasActiveFocus(conn.userId)
    ) {
      const owner = [...runtimes.ready.values()].find(
        (candidate) => candidate !== rt && candidate.sim.hasActiveFocus(conn.userId),
      );
      if (owner) {
        const { transferred, result } = owner.sim.transferFocusTo(rt.sim, conn.userId, t);
        runtimes.emit(transferred ? rt : owner, result, t);
      }
    }
    if (msg.type === "focus:stop" || msg.type === "focus:confirm") {
      const owner = [...runtimes.ready.values()].find((candidate) =>
        candidate.sim.hasActiveFocus(conn.userId),
      );
      if (owner && owner !== rt) {
        const result =
          msg.type === "focus:stop"
            ? owner.sim.stopFocus(conn.userId, msg.clientMsgId, t)
            : owner.sim.confirmFocus(conn.userId, msg, t);
        runtimes.emit(owner, result, t, conn);
        return;
      }
    }
    const activeId = rt.sim.activeFocusSessionId(conn.userId);
    const sameConnection = activeId !== undefined && activeId === focusStartedByConnection.get(conn);
    const result =
      msg.type === "focus:start"
        ? rt.sim.startFocus(conn.userId, msg, t, sameConnection)
        : rt.sim.handle(conn.userId, msg, t);
    for (const fact of result.facts) {
      if (fact.kind === "focus_started" && fact.userId === conn.userId) {
        focusStartedByConnection.set(conn, fact.focusSessionId);
      }
    }
    runtimes.emit(rt, result, t);
    if (msg.type === "presence:set") await presenceWriter.set(conn, msg.state);
  };

  const handleMessage = async (conn: Conn, msg: ClientMessage): Promise<void> => {
    switch (msg.type) {
      case "connection:ping":
        return sendTo(conn, {
          type: "connection:pong",
          clientT: msg.clientT,
          t: now(),
          ...(conn.runtime?.sim.consumeInputStats(conn.userId) ?? { tick: 0, late: 0 }),
        });
      case "space:join":
        return join(conn, msg);
      default:
        break;
    }
    const rt = conn.runtime;
    if (conn.state !== "joined" || !rt) {
      const clientMsgId = "clientMsgId" in msg ? msg.clientMsgId : undefined;
      return reject(conn, msg.type, "not_joined", { clientMsgId });
    }
    if (rt.conns.get(conn.userId) !== conn) return;
    if (msg.type === "camera:view") return;
    if (msg.type === "space:leave") {
      const t = now();
      rt.spectators.stop(conn);
      conn.leftExplicitly = true;
      runtimes.emit(rt, rt.sim.leave(conn.userId, t), t);
      await presenceWriter.remove(conn);
      rt.conns.delete(conn.userId);
      return closeConn(conn, "normal", false);
    }
    return handleJoined(conn, rt, msg);
  };

  return Object.assign(handleMessage, { sweepMapPings: mapPing.sweep });
}
