/**
 * Xử lý từng message client->server đã giải mã của một connection: `space:join`, `space:leave`, ping, và giao phần còn lại cho `SpaceSim.handle`.
 * Spec: spec/04-realtime.md §2, §4, §9.
 */
import type { Db } from "@xom/db";
import type { ClientMessage, ServerMessage } from "@xom/protocol";
import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import { checkDm, loadMemberProfile } from "@xom/services";
import { type CloseReason, type Conn, isDead } from "./connection.ts";
import type { DedupCache } from "./dedup.ts";
import type { Logger } from "./logger.ts";
import type { SpaceRuntime, SpaceRuntimes } from "./space-runtime.ts";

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

/** Mã từ chối của `message:rejected`. */
type RejectCode = Extract<ServerMessage, { type: "message:rejected" }>["code"];

/** Những thứ {@link createMessageHandler} cần từ world. */
export interface MessageHandlerDeps {
  db: Db;
  log: Logger;
  now: () => number;
  dedup: DedupCache;
  runtimes: SpaceRuntimes;
  sendTo: (conn: Conn, msg: ServerMessage) => void;
  reject: (
    conn: Conn,
    refType: string,
    code: RejectCode,
    extra?: { clientMsgId?: string; detail?: string; retryAfterMs?: number },
  ) => void;
  closeConn: (conn: Conn, reason: CloseReason, retryable: boolean, retryAfterMs?: number) => void;
}

/** Dựng hàm xử lý message của connection; trả {@link handleMessage}. */
export function createMessageHandler({
  db,
  log,
  now,
  dedup,
  runtimes,
  sendTo,
  reject,
  closeConn,
}: MessageHandlerDeps) {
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
      rt = await runtimes.runtimeFor(conn.spaceId);
      rt.pendingJoins++;
      const profile = await loadMemberProfile({ db }, conn.spaceId, conn.userId, conn.role);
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
      runtimes.emit(rt, rt.sim.join(profile, t), t);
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
        const verdict = await checkDm({ db }, conn.userId, msg.toUserId);
        if (verdict !== "ok")
          return reject(conn, msg.type, verdict === "not_found" ? "not_found" : "forbidden", { clientMsgId });
        if (isDead(conn)) return;
      }
    }
    const t = now();
    runtimes.emit(rt, rt.sim.handle(conn.userId, msg, t), t);
  };

  /** Điểm rẽ nhánh theo `type`: `connection:ping` và `space:join` xử lý ngay; còn lại cần đã `joined`; `camera:view` bị bỏ qua (giai đoạn 1); `space:leave` cho avatar rời hẳn và đóng `normal`. */
  const handleMessage = (conn: Conn, msg: ClientMessage): void | Promise<void> => {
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
    if (rt.conns.get(conn.userId) !== conn) return; // replaced tab, about to be closed
    if (msg.type === "camera:view") return; // phase 1: server ignores it (spec/04 §3)
    if (msg.type === "space:leave") {
      const t = now();
      conn.leftExplicitly = true;
      runtimes.emit(rt, rt.sim.leave(conn.userId, t), t);
      rt.conns.delete(conn.userId);
      return closeConn(conn, "normal", false);
    }
    return handleJoined(conn, rt, msg);
  };

  return handleMessage;
}
