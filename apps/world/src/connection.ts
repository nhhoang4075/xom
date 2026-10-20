/** Trạng thái và kiểu dùng chung cho một connection WebSocket của world. Spec: spec/04-realtime.md §2. */
import type { Role } from "@xom/core/rules";
import type { ServerMessage } from "@xom/protocol";
import type { ServerWebSocket } from "bun";
import { ConnectionLimiter } from "./rate-limit.ts";
import type { SpaceRuntime } from "./space-runtime.ts";

/** Lý do đóng của `connection:closing`. */
export type CloseReason = Extract<ServerMessage, { type: "connection:closing" }>["reason"];

/** Trạng thái một connection: `await_join` (chờ `space:join`), `joining` (đang nạp hồ sơ), `joined` (đã vào xóm), `closed`. */
export type ConnState = "await_join" | "joining" | "joined" | "closed";

/**
 * Một connection WebSocket (một tab) của một người dùng vào một xóm; được tạo sau khi connection token hợp lệ, trước khi nâng cấp WebSocket.
 * Giữ trạng thái, bộ giới hạn tốc độ, runtime của xóm sau khi vào, và hàng đợi để xử lý tuần tự message của chính connection này.
 */
export class Conn {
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
    public role: Role,
    readonly openedAt: number,
  ) {
    this.lastSeen = openedAt;
  }
}

/** Connection đã đóng hoặc đang đóng thì bỏ qua mọi việc dở dang. */
export const isDead = (c: Conn): boolean => c.closing || c.state === "closed";
