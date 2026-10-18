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

/** Hằng số: frame lớn nhất (byte) Bun nhận trước khi đóng socket (mã 1009). Codec vẫn từ chối frame > 4 KB bằng `payload_too_large`. */
export const MAX_FRAME_BYTES = 16 * 1024;
/** Hằng số: `space:join` phải đến trong 10 giây (ms) kể từ khi mở WebSocket, nếu không đóng với `idle_timeout` (spec/04 §2). */
export const JOIN_TIMEOUT_MS = 10_000;
/** Hằng số: không nhận frame nào trong 45 giây (ms) thì đóng với `idle_timeout` (spec/04 §2). */
export const IDLE_TIMEOUT_MS = 45_000;
/** Hằng số: runtime của xóm trống được giải phóng sau chừng này ms kể từ khi avatar cuối biến mất (30 giây ân hạn nằm trong `SpaceSim`). */
export const SPACE_DISPOSE_GRACE_MS = 60_000;
/** Hằng số: chu kỳ (ms) xả hàng đợi fact xuống DB. */
export const FLUSH_INTERVAL_MS = 500;
/** Hằng số: chu kỳ (ms) kiểm tra lại người đang kết nối còn là thành viên, chưa bị cấm không (tạm thay BusEvent cho tới khi có Redis). */
export const MEMBERSHIP_RECHECK_MS = 30_000;
const FLUSH_EARLY_THRESHOLD = 200;
const MAX_TOKEN_LENGTH = 256;

type CloseReason = Extract<ServerMessage, { type: "connection:closing" }>["reason"];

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

/** Các message client->server mà world chưa làm (tập trung, nhịp chung, đồ vật, cảm ơn, media); trả `message:rejected` với `unavailable`. */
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

/** Trạng thái một connection: `await_join` (chờ `space:join`), `joining` (đang nạp hồ sơ), `joined` (đã vào xóm), `closed`. */
type ConnState = "await_join" | "joining" | "joined" | "closed";

/**
 * Một connection WebSocket (một tab) của một người dùng vào một xóm; được tạo sau khi connection token hợp lệ, trước khi nâng cấp WebSocket.
 * Giữ trạng thái, bộ giới hạn tốc độ, runtime của xóm sau khi vào, và hàng đợi để xử lý tuần tự message của chính connection này.
 */
class Conn {
  state: ConnState = "await_join";
  ws!: ServerWebSocket<Conn>;
  readonly limiter = new ConnectionLimiter();
  lastSeen: number;
  runtime: SpaceRuntime | null = null;
  leftExplicitly = false;
  closing = false;
  /** Số việc bất đồng bộ (join, kiểm tra DM) đang chờ; khác 0 thì message mới xếp hàng sau `tail`. */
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

/** Trạng thái sống của một xóm trong bộ nhớ world: `SpaceSim` cùng các connection đang nối. Tạo khi có người vào đầu tiên, bỏ sau `SPACE_DISPOSE_GRACE_MS` khi trống. */
interface SpaceRuntime {
  spaceId: string;
  sim: SpaceSim;
  /** The one live connection per user in this space (a second tab replaces the first). */
  conns: Map<string, Conn>;
  /** Everyone who joined during this runtime's life; used to `leave` them on shutdown. */
  known: Set<string>;
  /** Id các zone có trong bảng `zones`; chỉ zone này được ghi `zone_visits` và chat. */
  persistedZoneIds: Set<string>;
  /** Mốc (epoch ms) runtime bắt đầu trống, hoặc `null` nếu còn người. */
  emptySince: number | null;
  /** Số lượt `space:join` đang nạp dở, để runtime không bị giải phóng giữa chừng. */
  pendingJoins: number;
}

/** Tuỳ chọn khởi động world cho {@link startWorld}; ngoài `config`, `db`, `clock` đều có thể thay trong test. */
export interface WorldOptions {
  config: WorldConfig;
  db: Db;
  clock: Clock;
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
export interface World {
  /** Máy chủ `Bun.serve` bên dưới. */
  server: Server<Conn>;
  readonly port: number;
  /** Chạy đúng một tick cho mọi xóm (và dọn dẹp mỗi giây); chỉ test gọi trực tiếp khi `timers: false`. */
  tickOnce(now?: number): void;
  /** Ghi mọi fact đang chờ xuống DB. */
  flush(): Promise<void>;
  /** Kiểm tra lại thành viên đang kết nối với `space_members` / `space_bans`; production chạy từ tick mỗi `MEMBERSHIP_RECHECK_MS`, test gọi trực tiếp. */
  recheckMembership(): Promise<void>;
  /** Tắt êm: ngừng nhận kết nối, đóng mọi connection bằng `server_restart`, cho mọi avatar rời và xả hết fact. */
  shutdown(): Promise<void>;
  /** Số liệu nhanh: số xóm đang chạy, số connection và số fact chờ ghi. */
  stats(): { spaces: number; connections: number; pendingFacts: number };
}

/** Connection đã đóng hoặc đang đóng thì bỏ qua mọi việc dở dang. */
const isDead = (c: Conn): boolean => c.closing || c.state === "closed";

// ---------- world ----------

/**
 * Khởi động world: nạp cấu hình, dọn `zone_visits` mồ côi, mở `Bun.serve` (`/health`, `/ws`) và chạy vòng tick 15 Hz cùng vòng xả fact.
 * Thin shell quanh `SpaceSim` (packages/core/sim): kiểm tra nâng cấp -> giải mã/kiểm tra/giới hạn tốc độ -> `SpaceSim.handle` -> định tuyến `Outgoing` theo `Target` -> xếp hàng fact. Spec: spec/04, spec/03 §2.
 */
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
  /** userId -> mọi connection đang sống của người đó (ở mọi xóm), dùng để chuyển tin riêng đến mọi tab. */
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

  /**
   * Gửi một `Outgoing` của `SpaceSim` theo `Target`: cả xóm (trừ `except`) hoặc một danh sách người.
   * Message mã hoá một lần cho mọi người nhận. Tin riêng (`chat:message` kênh `dm`) đến mọi tab của cả hai người ở mọi xóm (spec/04 §9).
   */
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

  /** Đưa kết quả `SimResult` của `SpaceSim` ra ngoài: định tuyến mọi `Outgoing`, nhớ `message:acked` vào bộ khử trùng, và xếp các fact đáng lưu (zone có trong DB) vào hàng đợi ghi. */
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

  /** Dựng runtime của một xóm: nạp bản đồ, tạo `SpaceSim`, gieo lịch sử chat 24 giờ cho từng zone. */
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

  /** Lấy runtime của xóm; nếu chưa có thì tạo, và nhiều người vào cùng lúc dùng chung một lần tạo. */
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

  /**
   * Xử lý `space:join`: kiểm tra phiên bản giao thức và `spaceId` khớp token, nạp hồ sơ, đẩy tab cũ cùng xóm ra (`replaced`, spec/04 §2), rồi `SpaceSim.join` để gửi `space:snapshot`.
   * Lỗi nội bộ thì từ chối `internal` và đóng `server_restart` (có thể thử lại sau 5 giây).
   */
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

  /** Xử lý message của connection đã vào xóm: chặn message chưa làm, phát lại ack cũ nếu `clientMsgId` trùng, kiểm tra quyền nhắn tin riêng, rồi giao cho `SpaceSim.handle`. */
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

  /** Điểm rẽ nhánh theo `type`: `connection:ping` và `space:join` xử lý ngay; còn lại cần đã `joined`; `camera:view` bị bỏ qua (giai đoạn 1); `space:leave` cho avatar rời hẳn và đóng `normal`. */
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
    emit(rt, rt.sim.disconnect(conn.userId, t), t);
  };

  // ----- membership -----

  /**
   * Mời ra connection của người đã bị xoá khỏi xóm hoặc bị cấm (`removed`), và chuyển thay đổi vai trò vào `SpaceSim.setRole` (nó cũng đưa người ra khỏi zone không còn được vào).
   * Chạy ngoài tick, tick không bao giờ chờ nó; chỉ một lượt chạy tại một thời điểm.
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

  /** Một nhịp tick: `SpaceSim.tick` cho từng xóm rồi phát kết quả (lỗi một xóm không cản xóm khác). Mỗi giây dọn dẹp: đóng connection chờ join quá lâu hoặc im quá `IDLE_TIMEOUT_MS`, giải phóng xóm trống, quét bộ khử trùng. Định kỳ kích hoạt {@link recheckMembership}; xả sớm khi hàng đợi fact đầy. */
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
