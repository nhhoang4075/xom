/**
 * apps/world: Bun.serve WebSocket server. Thin shell around `SpaceSim` (packages/core/sim):
 *   upgrade security -> codec/validation/rate limit -> SpaceSim.handle -> route `Outgoing` by `Target` -> queue `facts`.
 * Spec: spec/04-realtime.md, spec/03-architecture.md §2, §5, spec/06-data.md.
 */
import type { Clock } from "@xom/core/ports/clock";
import { type Outgoing, type SimFact, type SimResult, SpaceSim, TICK_MS } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { ClientMessage, ServerMessage } from "@xom/protocol";
import { decodeClientMessage, encodeServerMessage } from "@xom/protocol/codec";
import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import { AppError, verifyConnectionToken } from "@xom/services";
import type { Server, ServerWebSocket } from "bun";
import type { WorldConfig } from "./config.ts";
import { DedupCache } from "./dedup.ts";
import {
  closeStaleZoneVisits,
  consoleLogger,
  FactWriter,
  type Logger,
  loadZoneHistory,
} from "./persistence.ts";
import { checkDm, currentMembers, loadMemberProfile, loadSpaceMap } from "./profile.ts";
import { ConnectionLimiter } from "./rate-limit.ts";

// ---------- constants (spec/04) ----------

/** Largest frame Bun accepts before closing the socket (1009). The codec still rejects > 4 KB with payload_too_large. */
export const MAX_FRAME_BYTES = 16 * 1024;
/** `space:join` must arrive within 10 s of opening (spec/04 §2). */
export const JOIN_TIMEOUT_MS = 10_000;
/** No inbound frame for 45 s -> `idle_timeout` (spec/04 §2). */
export const IDLE_TIMEOUT_MS = 45_000;
/** An empty runtime is dropped this long after its last avatar is gone (the 30 s grace is inside SpaceSim). */
export const SPACE_DISPOSE_GRACE_MS = 60_000;
export const FLUSH_INTERVAL_MS = 500;
/** How often connected members are re-checked against space_members / space_bans (until BusEvents exist). */
export const MEMBERSHIP_RECHECK_MS = 30_000;
const FLUSH_EARLY_THRESHOLD = 200;
const MAX_TOKEN_LENGTH = 256;

type CloseReason = Extract<ServerMessage, { type: "connection:closing" }>["reason"];

/** WebSocket close codes. 1003 for text frames is spec'd; the rest are the closest standard codes. */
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

/** C->S messages the world does not implement yet (focus, rhythm, items, thanks, media). */
const UNIMPLEMENTED = new Set<string>([
  "media:renew",
  "focus:start",
  "focus:stop",
  "focus:confirm",
  "rhythm:start",
  "rhythm:stop",
  "rhythm:join",
  "rhythm:leave",
  "item:set_state",
  "thanks:send",
]);

// ---------- types ----------

type ConnState = "await_join" | "joining" | "joined" | "closed";

class Conn {
  state: ConnState = "await_join";
  ws!: ServerWebSocket<Conn>;
  readonly limiter = new ConnectionLimiter();
  lastSeen: number;
  runtime: SpaceRuntime | null = null;
  leftExplicitly = false;
  closing = false;
  /** Serialises async work (join, DM checks) so messages of one connection are handled in order. */
  busy = 0;
  tail: Promise<void> = Promise.resolve();

  constructor(
    readonly userId: string,
    readonly spaceId: string,
    public role: import("@xom/core/rules").Role,
    readonly openedAt: number,
  ) {
    this.lastSeen = openedAt;
  }
}

interface SpaceRuntime {
  spaceId: string;
  sim: SpaceSim;
  /** The one live connection per user in this space (a second tab replaces the first). */
  conns: Map<string, Conn>;
  /** Everyone who joined during this runtime's life; used to `leave` them on shutdown. */
  known: Set<string>;
  persistedZoneIds: Set<string>;
  emptySince: number | null;
  pendingJoins: number;
}

export interface WorldOptions {
  config: WorldConfig;
  db: Db;
  clock: Clock;
  newId?: () => string;
  random?: () => number;
  logger?: Logger;
  /** false in tests: they call `tickOnce` / `flush` themselves. */
  timers?: boolean;
}

export interface World {
  server: Server<Conn>;
  readonly port: number;
  tickOnce(now?: number): void;
  flush(): Promise<void>;
  /** Exposed for tests; runs every MEMBERSHIP_RECHECK_MS from the tick. */
  recheckMembership(): Promise<void>;
  shutdown(): Promise<void>;
  stats(): { spaces: number; connections: number; pendingFacts: number };
}

const isDead = (c: Conn): boolean => c.closing || c.state === "closed";

// ---------- world ----------

export async function startWorld(opts: WorldOptions): Promise<World> {
  const { config, db, clock } = opts;
  const log = opts.logger ?? consoleLogger;
  const newId = opts.newId ?? (() => Bun.randomUUIDv7());
  const random = opts.random ?? Math.random;
  const now = () => clock.now().getTime();

  const writer = new FactWriter(db, newId, log);
  const dedup = new DedupCache();
  const ready = new Map<string, SpaceRuntime>();
  const creating = new Map<string, Promise<SpaceRuntime>>();
  /** userId -> every live connection of that user (any space): DM fan-out. */
  const userConns = new Map<string, Set<Conn>>();
  const allConns = new Set<Conn>();
  let shuttingDown = false;
  let lastHousekeeping = 0;
  let lastMembershipCheck = 0;
  let membershipCheckRunning = false;

  const closed = await closeStaleZoneVisits(db);
  if (closed > 0) log.warn(`closed ${closed} stale zone_visits left open by a previous run`);

  // ----- sending -----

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
      // avatars:delta is the hot path and built by SpaceSim from typed data; everything else is validated.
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

  const reject = (
    conn: Conn,
    refType: string,
    code: Extract<ServerMessage, { type: "message:rejected" }>["code"],
    extra: { clientMsgId?: string; detail?: string; retryAfterMs?: number } = {},
  ) => sendTo(conn, { type: "message:rejected", refType, code, ...extra });

  const closeConn = (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => {
    if (conn.closing || conn.state === "closed") return;
    conn.closing = true;
    sendTo(conn, {
      type: "connection:closing",
      reason,
      retryable,
      ...(retryAfterMs ? { retryAfterMs } : {}),
    });
    try {
      conn.ws.close(CLOSE_CODES[reason], reason);
    } catch {
      // already closed
    }
  };

  const persistable = (rt: SpaceRuntime, f: SimFact): boolean => {
    if (f.kind === "chat_sent") {
      const m = f.chatMessage;
      return m.channel !== "zone" || (m.zoneId !== null && rt.persistedZoneIds.has(m.zoneId));
    }
    return rt.persistedZoneIds.has(f.zoneId);
  };

  /** Route one `Outgoing` by `Target`. Encoded once per outgoing, not per recipient. */
  const route = (rt: SpaceRuntime, out: Outgoing) => {
    const bytes = encode(out.message);
    if (!bytes) return;
    const msg = out.message;
    if (out.to.kind === "space") {
      for (const c of rt.conns.values()) if (c.userId !== out.to.except) sendBytes(c, bytes);
      return;
    }
    if (msg.type === "chat:message" && msg.chatMessage.channel === "dm") {
      // DM reaches every tab of both people, in every space (spec/04 §9). Single process, so no Redis hop yet.
      // TODO: publish on a Redis user topic when more than one world process exists.
      for (const id of out.to.userIds) for (const c of userConns.get(id) ?? []) sendBytes(c, bytes);
      return;
    }
    for (const id of out.to.userIds) {
      const c = rt.conns.get(id);
      if (c) sendBytes(c, bytes);
    }
  };

  const emit = (rt: SpaceRuntime, res: SimResult, at: number) => {
    for (const o of res.out) {
      route(rt, o);
      const m = o.message;
      if (m.type === "message:acked" && o.to.kind === "users" && o.to.userIds[0])
        dedup.set(o.to.userIds[0], m, at);
    }
    if (res.facts.length > 0) {
      writer.enqueue(
        res.facts.filter((f) => persistable(rt, f)).map((fact) => ({ spaceId: rt.spaceId, fact })),
      );
    }
  };

  // ----- runtimes -----

  const createRuntime = async (spaceId: string): Promise<SpaceRuntime> => {
    const { data, persistedZoneIds } = await loadSpaceMap(db, spaceId);
    const sim = new SpaceSim({ spaceId, map: data, newId, random });
    const t = now();
    for (const zoneId of persistedZoneIds)
      sim.seedZoneHistory(zoneId, await loadZoneHistory(db, spaceId, zoneId, t));
    const rt: SpaceRuntime = {
      spaceId,
      sim,
      conns: new Map(),
      known: new Set(),
      persistedZoneIds,
      emptySince: null,
      pendingJoins: 0,
    };
    ready.set(spaceId, rt);
    return rt;
  };

  const runtimeFor = (spaceId: string): Promise<SpaceRuntime> => {
    const have = ready.get(spaceId);
    if (have) return Promise.resolve(have);
    let p = creating.get(spaceId);
    if (!p) {
      p = createRuntime(spaceId).finally(() => creating.delete(spaceId));
      creating.set(spaceId, p);
    }
    return p;
  };

  // ----- message handling -----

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
      rt = await runtimeFor(conn.spaceId);
      rt.pendingJoins++;
      const profile = await loadMemberProfile(db, conn.spaceId, conn.userId, conn.role);
      if (isDead(conn)) return;
      if (!profile) {
        reject(conn, msg.type, "unauthenticated");
        return closeConn(conn, "unauthenticated", false);
      }
      const prev = rt.conns.get(conn.userId);
      if (prev && prev !== conn) {
        // Second tab in the SAME space replaces the first (spec/04 §2); other spaces keep their tabs.
        rt.conns.delete(conn.userId);
        closeConn(prev, "replaced", false);
      }
      rt.conns.set(conn.userId, conn);
      rt.known.add(conn.userId);
      rt.emptySince = null;
      conn.runtime = rt;
      conn.state = "joined";
      const t = now();
      emit(rt, rt.sim.join(profile, t), t);
      // TODO: media:granted for space-{spaceId} once a shared MediaToken signer exists in packages/services.
    } catch (err) {
      log.error("join failed", err);
      reject(conn, msg.type, "internal");
      closeConn(conn, "server_restart", true, 5_000);
    } finally {
      if (rt) rt.pendingJoins--;
    }
  };

  const handleJoined = async (conn: Conn, rt: SpaceRuntime, msg: ClientMessage) => {
    const clientMsgId = "clientMsgId" in msg ? msg.clientMsgId : undefined;
    if (UNIMPLEMENTED.has(msg.type))
      return reject(conn, msg.type, "unavailable", { clientMsgId, detail: "not implemented yet" });
    if (clientMsgId !== undefined) {
      const prior = dedup.get(conn.userId, clientMsgId, now());
      if (prior) return sendTo(conn, prior); // same id again: replay the old ack, do nothing
    }
    if (msg.type === "chat:send") {
      // TODO: files in chat need the REST upload flow (source = chat) and an ownership check first.
      if (msg.fileId !== undefined)
        return reject(conn, msg.type, "unavailable", { clientMsgId, detail: "fileId not supported yet" });
      if (msg.channel === "dm" && msg.toUserId) {
        const verdict = await checkDm(db, conn.userId, msg.toUserId);
        if (verdict !== "ok")
          return reject(conn, msg.type, verdict === "not_found" ? "not_found" : "forbidden", { clientMsgId });
        if (isDead(conn)) return;
      }
    }
    const t = now();
    emit(rt, rt.sim.handle(conn.userId, msg, t), t);
  };

  const handleMessage = (conn: Conn, msg: ClientMessage): void | Promise<void> => {
    switch (msg.type) {
      case "connection:ping":
        return sendTo(conn, { type: "connection:pong", clientT: msg.clientT, t: now() });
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
    if (rt.conns.get(conn.userId) !== conn) return; // replaced tab, about to be closed
    if (msg.type === "camera:view") return; // phase 1: server ignores it (spec/04 §3)
    if (msg.type === "space:leave") {
      const t = now();
      conn.leftExplicitly = true;
      emit(rt, rt.sim.leave(conn.userId, t), t);
      rt.conns.delete(conn.userId);
      return closeConn(conn, "normal", false);
    }
    return handleJoined(conn, rt, msg);
  };

  /** Run `fn` now if nothing async is pending for this connection, else queue it behind the pending work. */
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
      // spec/04 §1: text frames close with 1003.
      conn.closing = true;
      try {
        conn.ws.close(1003, "binary frames only");
      } catch {
        // ignore
      }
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
        clientMsgId: "clientMsgId" in msg ? msg.clientMsgId : undefined,
        retryAfterMs: verdict.retryAfterMs,
      });
    }
    run(conn, () => handleMessage(conn, msg));
  };

  const onClose = (conn: Conn) => {
    if (conn.state === "closed") return;
    conn.state = "closed";
    allConns.delete(conn);
    const set = userConns.get(conn.userId);
    if (set) {
      set.delete(conn);
      if (set.size === 0) userConns.delete(conn.userId);
    }
    const rt = conn.runtime;
    if (!rt || rt.conns.get(conn.userId) !== conn) return; // replaced or never joined
    rt.conns.delete(conn.userId);
    if (conn.leftExplicitly || shuttingDown) return;
    // Unplanned disconnect: SpaceSim keeps the avatar for GRACE_MS; a new token resumes it.
    const t = now();
    emit(rt, rt.sim.disconnect(conn.userId, t), t);
  };

  // ----- membership -----

  /**
   * Removed or banned members are disconnected, role changes reach SpaceSim (which also moves people out of
   * zones they may no longer be in). Runs off the tick; the tick never awaits it.
   */
  const recheckMembership = async () => {
    if (membershipCheckRunning) return;
    membershipCheckRunning = true;
    try {
      for (const rt of [...ready.values()]) {
        const userIds = [...rt.conns.keys()];
        const roles = await currentMembers(db, rt.spaceId, userIds);
        for (const userId of userIds) {
          const conn = rt.conns.get(userId);
          if (!conn || isDead(conn)) continue;
          const role = roles.get(userId);
          const t = now();
          if (!role) {
            conn.leftExplicitly = true;
            emit(rt, rt.sim.leave(userId, t), t);
            rt.conns.delete(userId);
            closeConn(conn, "removed", false);
          } else if (role !== conn.role) {
            conn.role = role;
            emit(rt, rt.sim.setRole(userId, role, t), t);
          }
        }
      }
    } catch (err) {
      log.error("membership recheck failed", err);
    } finally {
      membershipCheckRunning = false;
    }
  };

  // ----- tick -----

  const tickOnce = (at: number = now()) => {
    for (const rt of ready.values()) {
      try {
        emit(rt, rt.sim.tick(at), at);
      } catch (err) {
        log.error(`tick failed for space ${rt.spaceId}`, err);
      }
    }
    if (at - lastHousekeeping >= 1000) {
      lastHousekeeping = at;
      for (const c of allConns) {
        if (c.closing) continue;
        if (c.state === "await_join" && at - c.openedAt > JOIN_TIMEOUT_MS) closeConn(c, "idle_timeout", true);
        else if (at - c.lastSeen > IDLE_TIMEOUT_MS) closeConn(c, "idle_timeout", true);
      }
      for (const [spaceId, rt] of ready) {
        if (rt.sim.avatarCount > 0 || rt.conns.size > 0 || rt.pendingJoins > 0) {
          rt.emptySince = null;
        } else if (rt.emptySince === null) {
          rt.emptySince = at;
        } else if (at - rt.emptySince >= SPACE_DISPOSE_GRACE_MS) {
          ready.delete(spaceId);
          log.info(`disposed idle space ${spaceId}`);
        }
      }
      dedup.sweep(at);
    }
    if (at - lastMembershipCheck >= MEMBERSHIP_RECHECK_MS) {
      lastMembershipCheck = at;
      void recheckMembership();
    }
    if (writer.pending >= FLUSH_EARLY_THRESHOLD) void writer.flush();
  };

  // ----- server -----

  const server = Bun.serve<Conn>({
    port: config.port,
    async fetch(req, srv) {
      const url = new URL(req.url);
      if (url.pathname === "/health") return Response.json({ status: "ok" });
      if (url.pathname !== "/ws") return new Response("not found", { status: 404 });
      if (req.headers.get("upgrade")?.toLowerCase() !== "websocket")
        return new Response("upgrade required", { status: 426 });
      if (shuttingDown) return new Response("shutting down", { status: 503 });

      // Cross-Site WebSocket Hijacking: browsers always send Origin on WS; require the exact configured origin.
      if (req.headers.get("origin") !== config.webOrigin) return new Response("forbidden", { status: 403 });

      // Verify (and consume) the single-use token BEFORE upgrading.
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
        let set = userConns.get(conn.userId);
        if (!set) {
          set = new Set();
          userConns.set(conn.userId, set);
        }
        set.add(conn);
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

  let tickTimer: ReturnType<typeof setInterval> | undefined;
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  if (opts.timers !== false) {
    tickTimer = setInterval(() => tickOnce(), TICK_MS);
    flushTimer = setInterval(() => void writer.flush(), FLUSH_INTERVAL_MS);
  }

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(tickTimer);
    clearInterval(flushTimer);
    const stopped = server.stop(); // no new connections; resolves once existing sockets are closed below
    for (const c of [...allConns]) closeConn(c, "server_restart", true, 5_000);
    const t = now();
    for (const rt of ready.values()) {
      for (const userId of rt.known) emit(rt, rt.sim.leave(userId, t), t);
    }
    for (let i = 0; i < 3 && writer.pending > 0; i++) await writer.flush();
    await Promise.race([stopped, Bun.sleep(3_000)]);
    if (writer.pending > 0) log.error(`shutdown with ${writer.pending} unwritten facts`);
  };

  return {
    server,
    get port() {
      return server.port ?? 0;
    },
    tickOnce,
    flush: () => writer.flush(),
    recheckMembership,
    shutdown,
    stats: () => ({ spaces: ready.size, connections: allConns.size, pendingFacts: writer.pending }),
  };
}
