import type { Clock } from "@xom/core/ports/clock";
import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";
import type { MediaProvider } from "@xom/core/ports/media";
import type { NpcAssistant } from "@xom/core/ports/npc";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { Recorder } from "@xom/core/ports/recorder";
import type { UserTopic } from "@xom/core/ports/user-topic";
import type { ZoneRhythmStore } from "@xom/core/ports/zone-rhythm-store";
import {
  IDLE_TIMEOUT_MS,
  JOIN_TIMEOUT_MS,
  MAX_FRAME_BYTES,
  RECORDING_EGRESS_CHECK_EVERY_MS,
  ZONE_VISIT_TOUCH_MS,
} from "@xom/core/rules";
import { TICK_MS } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import { CHAT_SENT_EVENT_VERSION } from "@xom/protocol/bus";
import { decodeClientMessage, encodeServerMessage } from "@xom/protocol/codec";
import {
  AppError,
  closeStaleFocusSessions,
  closeStaleZoneVisits,
  listPendingFocusEndEvents,
  listProcessingRecordings,
  loadPlacedItem,
  loadPlacedPurchasedItem,
  loadUnlockedArea,
  loadZoneReservations,
  markFocusEndEventPublished,
  touchOpenFocusSessions,
  touchOpenZoneVisits,
  verifyConnectionToken,
  waitForLatestMigration,
} from "@xom/services";
import type { Server } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import { createChatRemovalSync } from "./chat-removal-sync.ts";
import { type CloseReason, Conn } from "./connection.ts";
import { DedupCache } from "./dedup.ts";
import { FactWriter } from "./fact-writer.ts";
import { emitFocusBusEvents } from "./focus-bus.ts";
import { consoleLogger, type Logger } from "./logger.ts";
import { createLookSync } from "./look-sync.ts";
import { createMediaGrants } from "./media-grants.ts";
import { createMediaRemovals } from "./media-removals.ts";
import { createMeetupReminderSync } from "./meetup-reminder-sync.ts";
import { createMeetupSync } from "./meetup-sync.ts";
import { createMemberEviction, WORLD_GROUP_PREFIX } from "./member-eviction.ts";
import { createMembershipCheck } from "./membership.ts";
import { createMessageHandler } from "./message-handler.ts";
import { createNotificationSync, WORLD_NOTIFICATION_GROUP } from "./notification-sync.ts";
import { createPresenceWriter, startPresenceRefresh } from "./presence-writer.ts";
import { createPrivacySync } from "./privacy-sync.ts";
import { createRecordingBusPublisher } from "./recording-bus.ts";
import { createRecordingEgressCheck } from "./recording-egress-check.ts";
import { createRecordingEgressFinisher, createRecordingEgressSync } from "./recording-egress-sync.ts";
import { createSpaceRuntimes } from "./space-registry.ts";
import { createThanksPublisher } from "./thanks-publisher.ts";
import { createTickScheduler } from "./tick-scheduler.ts";
import { createUserTopicConnections } from "./user-topic-connections.ts";
import { createWalletSync } from "./wallet-sync.ts";
import { createZoneAccessSync } from "./zone-access-sync.ts";
import { createZoneLeftPublisher } from "./zone-left-publisher.ts";
import { createZoneRecorder, type ZoneRecorder } from "./zone-recorder.ts";
import { createZoneReservationSync } from "./zone-reservation-sync.ts";
import { createZoneSettingsSync } from "./zone-settings-sync.ts";

export const FLUSH_INTERVAL_MS = 500;
const FLUSH_EARLY_THRESHOLD = 200;
const MAX_TOKEN_LENGTH = 256;

const CLOSE_CODES: Record<CloseReason, number> = {
  normal: 1000,
  replaced: 1000,
  removed: 1000,
  banned: 1000,
  space_deleted: 1000,
  unauthenticated: 1008,
  rate_limited: 1008,
  protocol_mismatch: 1002,
  idle_timeout: 1001,
  server_restart: 1012,
};

export interface WorldOptions {
  npcAssistant?: NpcAssistant;
  config: WorldConfig;
  db: Db;
  clock: Clock;
  media: MediaProvider;
  presenceStore: PresenceStore;
  userTopic: UserTopic;
  bus?: EventBus;
  zoneRhythmStore?: ZoneRhythmStore;
  recorder?: Recorder;
  newId?: () => string;
  random?: () => number;
  logger?: Logger;
  timers?: boolean;
  sleep?: (ms: number) => Promise<unknown>;
  retrySleep?: (ms: number) => Promise<unknown>;
}

export interface WorldServer {
  server: Server<Conn>;
  readonly port: number;
  tickOnce(now?: number): void;
  flush(): Promise<void>;
  recheckMembership(): Promise<void>;
  touchZoneVisits(): Promise<void>;
  checkRecordingEgress(): Promise<number>;
  refreshPresence(): Promise<void>;
  shutdown(): Promise<void>;
  stats(): { spaces: number; connections: number; pendingFacts: number };
}

export async function startWorld(opts: WorldOptions, signal?: AbortSignal): Promise<WorldServer> {
  const { config, db, clock, media, presenceStore, userTopic } = opts;
  const log = opts.logger ?? consoleLogger;
  await waitForLatestMigration({ db, logger: log }, signal);

  const newId = opts.newId ?? (() => Bun.randomUUIDv7());
  const random = opts.random ?? Math.random;
  const sleep = opts.sleep ?? Bun.sleep;
  const retrySleep = opts.retrySleep ?? Bun.sleep;
  const now = () => clock.now().getTime();

  const writer = new FactWriter(db, log);
  const zoneLeftPublisher = opts.bus && createZoneLeftPublisher({ db, bus: opts.bus, log });
  const thanksPublisher = opts.bus && createThanksPublisher({ db, bus: opts.bus, log });
  const dedup = new DedupCache();
  const allConns = new Set<Conn>();
  const presenceWriter = createPresenceWriter({ store: presenceStore, log, now });
  const topicReady = new WeakMap<Conn, Promise<void>>();
  let shuttingDown = false;
  let lastHousekeeping = 0;

  const closed = await closeStaleZoneVisits({ db });
  if (closed > 0) log.warn(`closed ${closed} stale zone_visits left open by a previous run`);
  const closedFocus = await closeStaleFocusSessions({ db });
  if (closedFocus.length > 0) {
    log.warn(`closed ${closedFocus.length} stale focus_sessions left open by a previous run`);
  }
  const pendingFocusEndEvents = await listPendingFocusEndEvents({ db });
  await emitFocusBusEvents(
    opts.bus,
    newId,
    log,
    pendingFocusEndEvents,
    { clock, retrySleep, random },
    (focusSessionId) => markFocusEndEventPublished({ db }, focusSessionId),
  );

  let zoneRecorder: ZoneRecorder | undefined;
  let recordingEgressCheck: ReturnType<typeof createRecordingEgressCheck> | undefined;
  let egressCheckTimer: ReturnType<typeof setInterval> | undefined;
  let egressTimersEnabled = false;
  const reconcileEgressCheckTimer = () => {
    if (!egressTimersEnabled || !recordingEgressCheck) return;
    if (recordingEgressCheck.hasProcessing()) {
      egressCheckTimer ??= setInterval(
        () => void checkRecordingEgress().catch((error) => log.error("recording egress check failed", error)),
        RECORDING_EGRESS_CHECK_EVERY_MS,
      );
    } else if (egressCheckTimer) {
      clearInterval(egressCheckTimer);
      egressCheckTimer = undefined;
    }
  };

  const sendBytes = (conn: Conn, bytes: Uint8Array) => {
    if (conn.state === "closed") return;
    try {
      conn.ws.sendBinary(bytes);
    } catch (err) {
      log.warn("send failed", err);
    }
  };

  const encode = (msg: ServerMessage): Uint8Array | null => {
    try {
      return encodeServerMessage(msg, { validate: msg.type !== "avatars:delta" });
    } catch (err) {
      log.error(`refusing to send invalid ${msg.type}`, err);
      return null;
    }
  };

  const sendTo = (conn: Conn, msg: ServerMessage) => {
    const bytes = encode(msg);
    if (bytes) sendBytes(conn, bytes);
  };

  const topicConnections = createUserTopicConnections(userTopic, encode, sendBytes);
  const userConns = topicConnections.userConns;

  const reject = (
    conn: Conn,
    refType: string,
    code: Extract<ServerMessage, { type: "message:rejected" }>["code"],
    extra: { clientMsgId?: string; detail?: string; retryAfterMs?: number } = {},
  ) => sendTo(conn, { type: "message:rejected", refType, code, ...extra });

  const closeConn = (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => {
    if (conn.closing || conn.state === "closed") return;
    conn.runtime?.spectators.stop(conn);
    conn.closing = true;
    sendTo(conn, {
      type: "connection:closing",
      reason,
      retryable,
      ...(retryAfterMs ? { retryAfterMs } : {}),
    });
    try {
      conn.ws.close(CLOSE_CODES[reason], reason);
    } catch {}
  };

  const mediaRemovals = createMediaRemovals({ media, log, clock, random, sleep, retrySleep });
  const mediaGrants = createMediaGrants({ clock, media, log, sendTo, removals: mediaRemovals });
  const runtimes = createSpaceRuntimes({
    npcSpaces: config.npcSpaces,
    assistant: opts.npcAssistant,
    db,
    log,
    newId,
    random,
    now,
    writer,
    dedup,
    userTopic,
    zoneRhythmStore: opts.zoneRhythmStore,
    userConns,
    sendBytes,
    encode,
    onOutgoing: mediaGrants.notify,
    onRecordingFacts: (rt, facts) => zoneRecorder?.handle(rt, facts),
  });
  const recordingBus = createRecordingBusPublisher(opts.bus, log, { clock, retrySleep, random });
  if (opts.recorder) {
    zoneRecorder = createZoneRecorder({
      db,
      recorder: opts.recorder,
      bus: recordingBus,
      log,
      now,
      runtimes,
      removals: mediaRemovals,
      retry: { clock, retrySleep, random },
      onProcessing: (recordingId) => recordingEgressCheck?.markProcessing(recordingId),
    });
    const staleRecordings = await zoneRecorder.recoverStale();
    if (staleRecordings > 0)
      log.warn(`closed ${staleRecordings} recordings left pending or recording by a previous run`);
  }
  const egressDeps = zoneRecorder
    ? {
        db,
        log,
        now,
        runtimes,
        zoneRecorder,
        bus: recordingBus,
        onFinished: (recordingId: string) => recordingEgressCheck?.markFinished(recordingId),
      }
    : undefined;
  if (egressDeps && opts.recorder) {
    recordingEgressCheck = createRecordingEgressCheck({
      listProcessing: () => listProcessingRecordings({ db }),
      log,
      now,
      recorder: opts.recorder,
      finish: createRecordingEgressFinisher(egressDeps),
      onProcessingChange: reconcileEgressCheckTimer,
    });
  }
  const checkRecordingEgress = () => recordingEgressCheck?.run() ?? Promise.resolve(0);
  if (recordingEgressCheck) await checkRecordingEgress();
  const walletSync = createWalletSync({ db, runtimes, userConns, now, encode, sendBytes });
  writer.onWritten = async (written) => {
    await emitFocusBusEvents(opts.bus, newId, log, written, { clock, retrySleep, random }, (focusSessionId) =>
      markFocusEndEventPublished({ db }, focusSessionId),
    );
    mediaGrants.revokeAfterVisitClosed(
      written,
      (spaceId, zoneId, userId) =>
        runtimes.ready.get(spaceId)?.sim.occupantsOf(zoneId).includes(userId) ?? false,
    );
    for (const { fact } of written) {
      if (fact.kind !== "chat_sent" || !opts.bus) continue;
      const m = fact.chatMessage;
      await opts.bus.publish({
        busEventId: newId(),
        type: "chat.sent",
        v: CHAT_SENT_EVENT_VERSION,
        t: m.t,
        spaceId: m.spaceId,
        data: {
          chatMessageId: m.chatMessageId,
          channel: m.channel,
          senderId: m.senderId,
          zoneId: m.zoneId,
          toUserId: m.toUserId,
          fileIds: m.fileIds,
          chatImageIds: m.chatImageIds,
          length: m.text.length,
          mentions: m.mentions,
          mentionAll: m.mentionAll,
        },
      });
    }
  };
  const revokeMedia = mediaGrants.revokeMembership;
  const removePresence = (conn: Conn) => void presenceWriter.remove(conn);
  const membership = createMembershipCheck({
    db,
    log,
    now,
    runtimes,
    closeConn,
    removePresence,
    revokeMedia,
  });

  const handleMessage = createMessageHandler({
    db,
    log,
    now,
    dedup,
    runtimes,
    mediaGrants,
    presenceWriter,
    recorderEnabled: opts.recorder !== undefined,
    flushFacts: async () => {
      await writer.flush();
      if (writer.pending) throw new Error("Pending World facts could not be persisted");
    },
    publishThanks: () => thanksPublisher?.flush(),
    sendTo,
    reject,
    closeConn,
  });

  const run = (conn: Conn, fn: () => void | Promise<void>) => {
    const onError = (err: unknown) => log.error("message handler failed", err);
    if (conn.busy === 0) {
      let r: void | Promise<void>;
      try {
        r = fn();
      } catch (err) {
        return onError(err);
      }
      if (!(r instanceof Promise)) return;
      conn.busy++;
      conn.tail = r.catch(onError).finally(() => {
        conn.busy--;
      });
      return;
    }
    conn.busy++;
    conn.tail = conn.tail
      .then(fn)
      .catch(onError)
      .finally(() => {
        conn.busy--;
      });
  };

  const onFrame = (conn: Conn, data: string | Buffer) => {
    if (conn.closing || conn.state === "closed") return;
    if (typeof data === "string") {
      conn.closing = true;
      try {
        conn.ws.close(1003, "binary frames only");
      } catch {}
      return;
    }
    const t = now();
    conn.lastSeen = t;
    const dec = decodeClientMessage(data);
    if (!dec.ok) {
      reject(
        conn,
        dec.type ?? "unknown",
        dec.reason === "too_large" ? "payload_too_large" : "validation_failed",
        {
          detail: dec.reason === "not_msgpack" ? "not msgpack" : undefined,
        },
      );
      if (conn.limiter.noteInvalid(t)) closeConn(conn, "rate_limited", true, 10_000);
      return;
    }
    const msg = dec.message;
    const verdict = conn.limiter.check(msg.type, t);
    if (verdict.kind === "abuse") return closeConn(conn, "rate_limited", true, 10_000);
    if (verdict.kind === "limited") {
      return reject(conn, msg.type, "rate_limited", {
        clientMsgId:
          msg.type === "npc:request" ? msg.requestId : "clientMsgId" in msg ? msg.clientMsgId : undefined,
        retryAfterMs: verdict.retryAfterMs,
      });
    }
    run(conn, async () => {
      await topicReady.get(conn);
      if (conn.closing || conn.state === "closed") return;
      await handleMessage(conn, msg);
    });
  };

  const onClose = (conn: Conn) => {
    if (conn.state === "closed") return;
    conn.state = "closed";
    conn.runtime?.spectators.stop(conn);
    allConns.delete(conn);
    void topicConnections.detach(conn).catch((err) => log.error("user topic unsubscribe failed", err));
    const rt = conn.runtime;
    if (!rt || rt.conns.get(conn.userId) !== conn) return;
    for (const resident of rt.residents.values()) resident.disconnect(conn);
    rt.conns.delete(conn.userId);
    void presenceWriter.remove(conn);
    if (conn.leftExplicitly || shuttingDown) return;
    const t = now();
    runtimes.emit(rt, rt.sim.disconnect(conn.userId, t), t);
  };

  const flushInBackground = () => {
    void writer.flush().then(() => {
      void zoneLeftPublisher?.flush();
      void thanksPublisher?.flush();
    });
  };

  const tickOnce = (at: number = now()) => {
    runtimes.tick(at);
    if (at - lastHousekeeping >= 1000) {
      lastHousekeeping = at;
      for (const c of allConns) {
        if (c.closing) continue;
        if (c.state === "await_join" && at - c.openedAt > JOIN_TIMEOUT_MS) closeConn(c, "idle_timeout", true);
        else if (at - c.lastSeen > IDLE_TIMEOUT_MS) closeConn(c, "idle_timeout", true);
      }
      runtimes.disposeIdle(at);
      dedup.sweep(at);
      walletSync.sweep(at);
      handleMessage.sweepMapPings(at);
    }
    membership.tick(at);
    if (writer.pending >= FLUSH_EARLY_THRESHOLD) flushInBackground();
  };

  const server = Bun.serve<Conn>({
    port: config.port,
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/health") return Response.json({ status: "ok" });
      if (url.pathname !== "/ws") return new Response("not found", { status: 404 });
      if (req.headers.get("upgrade")?.toLowerCase() !== "websocket")
        return new Response("upgrade required", { status: 426 });
      if (shuttingDown) return new Response("shutting down", { status: 503 });

      if (req.headers.get("origin") !== config.webOrigin) return new Response("forbidden", { status: 403 });

      const token = url.searchParams.get("token");
      if (!token || token.length > MAX_TOKEN_LENGTH) return new Response("unauthorized", { status: 401 });
      let verified: Awaited<ReturnType<typeof verifyConnectionToken>>;
      try {
        verified = await verifyConnectionToken({ db, clock }, token);
      } catch (err) {
        if (err instanceof AppError && err.code === "unauthenticated")
          return new Response("unauthorized", { status: 401 });
        log.error("token verification failed", err);
        return new Response("unavailable", { status: 503 });
      }
      const conn = new Conn(verified.userId, verified.spaceId, verified.role, now());
      if (!srv.upgrade(req, { data: conn })) return new Response("upgrade failed", { status: 500 });
      return undefined;
    },
    websocket: {
      maxPayloadLength: MAX_FRAME_BYTES,
      sendPings: true,
      idleTimeout: 120,
      backpressureLimit: 1024 * 1024,
      closeOnBackpressureLimit: true,
      perMessageDeflate: false,
      open(ws) {
        const conn = ws.data;
        conn.ws = ws;
        allConns.add(conn);
        const ready = topicConnections.attach(conn);
        topicReady.set(conn, ready);
        void ready.catch((err) => {
          log.error("user topic subscribe failed", err);
          closeConn(conn, "server_restart", true, 5_000);
        });
      },
      message(ws, data) {
        try {
          onFrame(ws.data, data);
        } catch (err) {
          log.error("frame handler crashed", err);
        }
      },
      close(ws) {
        try {
          onClose(ws.data);
        } catch (err) {
          log.error("close handler crashed", err);
        }
      },
    },
  });

  const touchZoneVisits = async () => {
    const activeRuntimes = [...runtimes.ready.values()].filter((runtime) => runtime.conns.size > 0);
    const spaceIds = activeRuntimes.map((runtime) => runtime.spaceId);
    if (spaceIds.length === 0) return;
    try {
      const at = clock.now();
      const sessionIds = activeRuntimes.flatMap((rt) =>
        [...rt.conns.keys()].flatMap((userId) => {
          const id = rt.sim.activeFocusSessionId(userId);
          return id ? [id] : [];
        }),
      );
      await Promise.all([
        touchOpenZoneVisits({ db }, { spaceIds, at }),
        touchOpenFocusSessions({ db }, { sessionIds, at }),
      ]);
    } catch (err) {
      log.error("activity touch failed", err);
    }
  };

  let touchTimer: ReturnType<typeof setInterval> | undefined;
  let stopPresenceRefresh: (() => void) | undefined;
  const tickScheduler = createTickScheduler({
    tickMs: TICK_MS,
    now,
    setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    onTick: () => tickOnce(),
  });
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  if (opts.timers !== false) {
    tickScheduler.start();
    flushTimer = setInterval(flushInBackground, FLUSH_INTERVAL_MS);
    touchTimer = setInterval(() => void touchZoneVisits(), ZONE_VISIT_TOUCH_MS);
    egressTimersEnabled = true;
    reconcileEgressCheckTimer();
    stopPresenceRefresh = startPresenceRefresh(() => presenceWriter.refresh(allConns));
  }

  let busHandle: EventBusHandle | undefined;
  let notificationBusHandle: EventBusHandle | undefined;
  if (opts.bus) {
    const onMemberLeft = createMemberEviction({
      log,
      now,
      runtimes,
      connections: () => allConns,
      closeConn,
      removePresence,
      revokeMedia,
    });
    const onZoneConfigured = createZoneAccessSync({ db, log, now, runtimes });
    const onZoneSettings = createZoneSettingsSync({ db, log, now, runtimes });
    const onLookChanged = createLookSync({ db, now, runtimes, userConns });
    const onPrivacyChanged = createPrivacySync({ db, now, runtimes, userConns });
    const onChatRemoved = createChatRemovalSync({ runtimes, userConns, now, encode, sendBytes });
    const onMeetupReminded = createMeetupReminderSync({ db, runtimes, now, encode, sendBytes });
    const onMeetupEvent = createMeetupSync({ runtimes, now, encode, sendBytes });
    const onReservationsChanged = createZoneReservationSync({
      log,
      now,
      runtimes,
      load: (spaceId, at) => loadZoneReservations({ db }, spaceId, at),
    });
    busHandle = await opts.bus.subscribe(
      {
        group: `${WORLD_GROUP_PREFIX}:${config.instance}`,
        consumer: config.instance,
        types: [
          "focus.confirmed",
          "member.left",
          "zone.configured",
          "look.changed",
          "privacy.changed",
          "wallet.changed",
          "item.purchased",
          "item.moved",
          "item.removed",
          "area.unlocked",
          "space.level_changed",
          "chat.removed",
          "meetup.created",
          "meetup.updated",
          "meetup.cancelled",
          "meetup.rsvp_changed",
          "meetup.reminded",
          "radio.playlist_changed",
        ],
      },
      async (busEvent) => {
        if (busEvent.type === "wallet.changed") {
          await walletSync.handle(busEvent);
          return;
        }
        if (busEvent.type === "item.purchased") {
          const { spaceId, data } = busEvent;
          if (!spaceId || data.walletOwner !== "space" || data.kind !== "furniture" || !data.spaceItemId)
            return;
          if (!(await runtimes.existing(spaceId))) return;
          const item = await loadPlacedPurchasedItem({ db }, spaceId, data.spaceItemId, data.purchaseId);
          const runtime = await runtimes.existing(spaceId);
          if (item && runtime) {
            const t = now();
            runtimes.emit(runtime, runtime.sim.placeItem(item, t), t);
          }
          return;
        }
        if (busEvent.type === "item.moved" || busEvent.type === "item.removed") {
          const { spaceId, data } = busEvent;
          if (!spaceId || !(await runtimes.existing(spaceId))) return;
          const item = await loadPlacedItem({ db }, spaceId, data.spaceItemId);
          const runtime = await runtimes.existing(spaceId);
          if (!runtime) return;
          const t = now();
          runtimes.emit(
            runtime,
            item ? runtime.sim.moveItem(item, t) : runtime.sim.removeItem(data.spaceItemId, t),
            t,
          );
          return;
        }
        if (busEvent.type === "focus.confirmed") {
          const owner = [...runtimes.ready.values()].find((runtime) =>
            runtime.sim.hasActiveFocus(busEvent.data.userId),
          );
          if (
            !owner?.sim.isPendingFocusCheck(
              busEvent.data.userId,
              busEvent.data.focusSessionId,
              busEvent.data.checkId,
            )
          ) {
            log.info(
              `ignored focus.confirmed: focusSessionId=${busEvent.data.focusSessionId} checkId=${busEvent.data.checkId}`,
            );
            return;
          }
          runtimes.emit(
            owner,
            owner.sim.confirmFocus(
              busEvent.data.userId,
              { focusSessionId: busEvent.data.focusSessionId, checkId: busEvent.data.checkId },
              busEvent.t,
            ),
            busEvent.t,
          );
          return;
        }
        if (busEvent.type === "radio.playlist_changed") {
          const runtime = busEvent.spaceId ? await runtimes.existing(busEvent.spaceId) : undefined;
          if (!runtime) return;
          await runtimes.refreshRadio(runtime);
          return;
        }
        if (busEvent.type === "area.unlocked") {
          const {
            spaceId,
            data: { areaKey },
          } = busEvent;
          if (!spaceId) return;
          const runtime = await runtimes.existing(spaceId);
          if (!runtime?.sim.map.areas.some((area) => area.areaKey === areaKey && !area.unlocked)) return;
          const area = await loadUnlockedArea({ db }, spaceId, areaKey);
          if (!area || runtimes.ready.get(spaceId) !== runtime) return;
          const t = now();
          runtimes.emit(runtime, runtime.sim.unlockArea(areaKey, area.questId, t), t);
          return;
        }
        if (busEvent.type === "space.level_changed") {
          const runtime = busEvent.spaceId ? await runtimes.existing(busEvent.spaceId) : undefined;
          if (runtime) {
            const t = now();
            runtimes.emit(runtime, runtime.sim.setSpaceLevel(busEvent.data.spaceLevel, t), t);
          }
          return;
        }
        if (busEvent.type === "chat.removed") {
          await onChatRemoved(busEvent);
          return;
        }
        if (busEvent.type === "meetup.reminded") {
          await onMeetupReminded(busEvent);
          return;
        }
        if (
          busEvent.type === "meetup.created" ||
          busEvent.type === "meetup.updated" ||
          busEvent.type === "meetup.cancelled" ||
          busEvent.type === "meetup.rsvp_changed"
        ) {
          await onMeetupEvent(busEvent);
          await onReservationsChanged(busEvent);
          return;
        }
        onMemberLeft(busEvent);
        await onZoneSettings(busEvent);
        await onZoneConfigured(busEvent);
        await onLookChanged(busEvent);
        await onPrivacyChanged(busEvent);
      },
    );
    const onNotificationCreated = createNotificationSync({ db, userTopic });
    const onEgressEnded = egressDeps ? createRecordingEgressSync(egressDeps) : undefined;
    notificationBusHandle = await opts.bus.subscribe(
      {
        group: WORLD_NOTIFICATION_GROUP,
        consumer: config.instance,
        types: onEgressEnded ? ["notification.created", "recording.egress_ended"] : ["notification.created"],
      },
      async (busEvent) => {
        if (busEvent.type === "recording.egress_ended") await onEgressEnded?.(busEvent);
        else await onNotificationCreated(busEvent);
      },
    );
  }

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await Promise.all([busHandle?.stop(), notificationBusHandle?.stop()]);
    tickScheduler.stop();
    clearInterval(flushTimer);
    clearInterval(touchTimer);
    clearInterval(egressCheckTimer);
    stopPresenceRefresh?.();
    const stopped = server.stop();
    for (const c of [...allConns]) closeConn(c, "server_restart", true, 5_000);
    runtimes.leaveAll(now());
    runtimes.tick(now());
    await zoneRecorder?.idle();
    for (let i = 0; i < 3 && writer.pending > 0; i++) await writer.flush();
    await runtimes.topicIdle();
    await topicConnections.close();
    await Promise.race([
      Promise.all([stopped, mediaRemovals.idle(), zoneLeftPublisher?.flush(), thanksPublisher?.flush()]),
      Bun.sleep(3_000),
    ]);

    mediaRemovals.stop();
    if (writer.pending > 0) log.error(`shutdown with ${writer.pending} unwritten facts`);
  };

  return {
    server,
    get port() {
      return server.port ?? 0;
    },
    tickOnce,
    flush: async () => {
      await writer.flush();
      await zoneLeftPublisher?.flush();
      await thanksPublisher?.flush();
      await zoneRecorder?.idle();
    },
    recheckMembership: membership.recheck,
    touchZoneVisits,
    checkRecordingEgress,
    refreshPresence: () => presenceWriter.refresh(allConns),
    shutdown,
    stats: () => ({ spaces: runtimes.ready.size, connections: allConns.size, pendingFacts: writer.pending }),
  };
}
