/**
 * apps/world: Bun.serve WebSocket server. Thin shell around `SpaceSim` (packages/core/sim):
 *   upgrade security -> codec/validation/rate limit -> SpaceSim.handle -> route `Outgoing` by `Target` -> queue `facts`.
 * Spec: spec/04-realtime.md, spec/03-architecture.md §2, §5, spec/06-data.md.
 * Runtime từng xóm ở `space-runtime.ts`, kiểm tra lại thành viên ở `membership.ts`.
 */
import type { Clock } from "@xom/core/ports/clock";
import type { EventBus, EventBusHandle } from "@xom/core/ports/event-bus";
import { IDLE_TIMEOUT_MS, JOIN_TIMEOUT_MS, MAX_FRAME_BYTES, ZONE_VISIT_TOUCH_MS } from "@xom/core/rules";
import { TICK_MS } from "@xom/core/sim";
import type { Db } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import { decodeClientMessage, encodeServerMessage } from "@xom/protocol/codec";
import { AppError, closeStaleZoneVisits, touchOpenZoneVisits, verifyConnectionToken } from "@xom/services";
import type { Server } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import { type CloseReason, Conn } from "./connection.ts";
import { DedupCache } from "./dedup.ts";
import { FactWriter } from "./fact-writer.ts";
import { consoleLogger, type Logger } from "./logger.ts";
import { createMemberEviction, WORLD_GROUP_PREFIX } from "./member-eviction.ts";
import { createMembershipCheck } from "./membership.ts";
import { createMessageHandler } from "./message-handler.ts";
import { createSpaceRuntimes } from "./space-runtime.ts";
import { createTickScheduler } from "./tick-scheduler.ts";
import { createZoneAccessSync } from "./zone-access-sync.ts";

// ---------- constants ----------

/** Hằng số: chu kỳ (ms) xả hàng đợi fact xuống DB. */
export const FLUSH_INTERVAL_MS = 500;
const FLUSH_EARLY_THRESHOLD = 200;
const MAX_TOKEN_LENGTH = 256;

/** Bảng đổi lý do đóng `connection:closing` sang mã đóng WebSocket. Mã 1003 cho frame văn bản có trong spec; còn lại là mã chuẩn gần nghĩa nhất. */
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

// ---------- types ----------

/** Tuỳ chọn khởi động world cho {@link startWorld}; ngoài `config`, `db`, `clock` đều có thể thay trong test. */
export interface WorldOptions {
  config: WorldConfig;
  db: Db;
  clock: Clock;
  /** EventBus để nhận `member.left` (đóng connection người bị mời ra/cấm trong ≤ 2 giây). Không truyền thì world chỉ dựa vào vòng kiểm tra `MEMBERSHIP_RECHECK_MS`. `shutdown` ngừng đăng ký nhưng KHÔNG đóng bus: bên tạo bus tự đóng. */
  bus?: EventBus;
  /** Hàm sinh id (mặc định UUIDv7). */
  newId?: () => string;
  /** Nguồn số ngẫu nhiên cho `SpaceSim` (mặc định `Math.random`). */
  random?: () => number;
  /** Nơi ghi log (mặc định {@link consoleLogger}). */
  logger?: Logger;
  /** Đặt `false` trong test để tắt vòng tick và xả tự động; test tự gọi `tickOnce` / `flush`. */
  timers?: boolean;
}

/** Tay cầm của world đang chạy do {@link startWorld} trả về. */
export interface WorldServer {
  /** Máy chủ `Bun.serve` bên dưới. */
  server: Server<Conn>;
  readonly port: number;
  /** Chạy đúng một tick cho mọi xóm (và dọn dẹp mỗi giây); chỉ test gọi trực tiếp khi `timers: false`. */
  tickOnce(now?: number): void;
  /** Ghi mọi fact đang chờ xuống DB. */
  flush(): Promise<void>;
  /** Kiểm tra lại thành viên đang kết nối với `space_members` / `space_bans`; production chạy từ tick mỗi `MEMBERSHIP_RECHECK_MS`, test gọi trực tiếp. */
  recheckMembership(): Promise<void>;
  /** Cập nhật `zone_visits.last_seen_at` của các lượt đang mở ở mọi xóm đang chạy (một câu lệnh); production chạy mỗi `ZONE_VISIT_TOUCH_MS`, test gọi trực tiếp. Lỗi chỉ ghi log. */
  touchZoneVisits(): Promise<void>;
  /** Tắt êm: ngừng đăng ký EventBus, ngừng nhận kết nối, đóng mọi connection bằng `server_restart`, cho mọi avatar rời và xả hết fact. */
  shutdown(): Promise<void>;
  /** Số liệu nhanh: số xóm đang chạy, số connection và số fact chờ ghi. */
  stats(): { spaces: number; connections: number; pendingFacts: number };
}

// ---------- world ----------

/**
 * Khởi động world: nạp cấu hình, dọn `zone_visits` mồ côi, mở `Bun.serve` (`/health`, `/ws`) và chạy vòng tick 15 Hz cùng vòng xả fact.
 * Thin shell quanh `SpaceSim` (packages/core/sim): kiểm tra nâng cấp -> giải mã/kiểm tra/giới hạn tốc độ -> `SpaceSim.handle` -> định tuyến `Outgoing` theo `Target` -> xếp hàng fact. Spec: spec/04, spec/03 §2.
 */
export async function startWorld(opts: WorldOptions): Promise<WorldServer> {
  const { config, db, clock } = opts;
  const log = opts.logger ?? consoleLogger;
  const newId = opts.newId ?? (() => Bun.randomUUIDv7());
  const random = opts.random ?? Math.random;
  const now = () => clock.now().getTime();

  const writer = new FactWriter(db, newId, log);
  const dedup = new DedupCache();
  /** userId -> mọi connection đang sống của người đó (ở mọi xóm), dùng để chuyển tin riêng đến mọi tab. */
  const userConns = new Map<string, Set<Conn>>();
  const allConns = new Set<Conn>();
  let shuttingDown = false;
  let lastHousekeeping = 0;

  const closed = await closeStaleZoneVisits({ db });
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

  const runtimes = createSpaceRuntimes({
    db,
    log,
    newId,
    random,
    now,
    writer,
    dedup,
    userConns,
    sendBytes,
    encode,
  });
  const membership = createMembershipCheck({ db, log, now, runtimes, closeConn });

  const handleMessage = createMessageHandler({ db, log, now, dedup, runtimes, sendTo, reject, closeConn });

  // ----- frames -----

  /** Chạy `fn` ngay nếu connection không còn việc bất đồng bộ nào, ngược lại xếp hàng sau việc đang chờ để message của một connection được xử lý đúng thứ tự. */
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

  /** Điểm vào mọi frame WebSocket: frame văn bản đóng bằng mã 1003; frame nhị phân được giải mã (hỏng thì `validation_failed` hoặc `payload_too_large`, quá nhiều lần thì đóng), qua giới hạn tốc độ (`rate_limited` hoặc đóng khi lạm dụng) rồi vào {@link handleMessage}. */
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

  /** Dọn khi WebSocket đóng: bỏ khỏi các bảng theo dõi. Nếu ngắt không chủ ý thì `SpaceSim.disconnect` giữ avatar trong thời gian ân hạn để token mới nối lại; tab bị thay thế hay rời chủ động thì không. */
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
    runtimes.emit(rt, rt.sim.disconnect(conn.userId, t), t);
  };

  // ----- tick -----

  /** Một nhịp tick: `SpaceSim.tick` cho từng xóm. Mỗi giây dọn dẹp: đóng connection chờ join quá lâu hoặc im quá `IDLE_TIMEOUT_MS`, giải phóng xóm trống, quét bộ khử trùng. Định kỳ kích hoạt kiểm tra thành viên; xả sớm khi hàng đợi fact đầy. */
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
    }
    membership.tick(at);
    if (writer.pending >= FLUSH_EARLY_THRESHOLD) void writer.flush();
  };

  // ----- server -----

  const server = Bun.serve<Conn>({
    port: config.port,
    /** Cổng HTTP của world: `/health` trả `ok`; `/ws` là nâng cấp WebSocket. Trước khi nâng cấp phải qua lần lượt: có header `Upgrade: websocket` (426), không đang tắt (503), `Origin` đúng `WEB_ORIGIN` (403, chống Cross-Site WebSocket Hijacking), có `token` không quá 256 ký tự và connection token hợp lệ, dùng một lần (401; lỗi khác 503). */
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

  /** Spec 06: world cập nhật `last_seen_at` của lượt vào zone đang mở theo lô, tối đa 30 giây một lần. Không có xóm nào đang chạy thì không làm gì. */
  const touchZoneVisits = async () => {
    const spaceIds = [...runtimes.ready.keys()];
    if (spaceIds.length === 0) return;
    try {
      await touchOpenZoneVisits({ db }, { spaceIds, at: clock.now() });
    } catch (err) {
      log.error("zone visit touch failed", err);
    }
  };

  let touchTimer: ReturnType<typeof setInterval> | undefined;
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
    flushTimer = setInterval(() => void writer.flush(), FLUSH_INTERVAL_MS);
    touchTimer = setInterval(() => void touchZoneVisits(), ZONE_VISIT_TOUCH_MS);
  }

  // Every instance gets its own group so each one sees every event (consumers of one group split the events between them).
  let busHandle: EventBusHandle | undefined;
  if (opts.bus) {
    const onMemberLeft = createMemberEviction({ log, now, runtimes, connections: () => allConns, closeConn });
    const onZoneConfigured = createZoneAccessSync({ db, log, now, runtimes });
    busHandle = await opts.bus.subscribe(
      {
        group: `${WORLD_GROUP_PREFIX}:${config.instance}`,
        consumer: config.instance,
        types: ["member.left", "zone.configured"],
      },
      async (event) => {
        onMemberLeft(event);
        await onZoneConfigured(event);
      },
    );
  }

  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await busHandle?.stop();
    tickScheduler.stop();
    clearInterval(flushTimer);
    clearInterval(touchTimer);
    const stopped = server.stop(); // no new connections; resolves once existing sockets are closed below
    for (const c of [...allConns]) closeConn(c, "server_restart", true, 5_000);
    runtimes.leaveAll(now());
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
    recheckMembership: membership.recheck,
    touchZoneVisits,
    shutdown,
    stats: () => ({ spaces: runtimes.ready.size, connections: allConns.size, pendingFacts: writer.pending }),
  };
}
