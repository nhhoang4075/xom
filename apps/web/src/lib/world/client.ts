/**
 * WebSocket connection to apps/world: connection token → open → `space:join` → snapshot/deltas.
 * Frames are binary MessagePack, always through the protocol codec. On a close that the server marked retryable
 * (or an unexpected drop) it fetches a fresh token and rejoins with backoff.
 */
import {
  type ClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from "@xom/protocol";
import { api } from "#src/lib/api/endpoints.ts";
import { reconnectDelay } from "#src/lib/world/backoff.ts";

/** Encode with the protocol codec; the cast narrows the buffer type that DOM typings insist on. */
function frame(msg: ClientMessage): Uint8Array<ArrayBuffer> {
  return encodeClientMessage(msg) as Uint8Array<ArrayBuffer>;
}

/** Trạng thái kết nối tới world: `connecting` (lần nối đầu), `open` (đã nhận `space:snapshot`), `reconnecting` (đang chờ nối lại), `closed` (dừng hẳn). */
export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed";

/** Các hàm gọi lại của {@link WorldClient} cho giao diện. */
export interface WorldClientEvents {
  /** Gọi với mỗi message server gửi đã giải mã và kiểm tra. */
  onMessage: (msg: ServerMessage) => void;
  /** Gọi với mỗi `connection:pong`, kèm giờ client (`performance.now()`) lúc nhận. */
  onPong: (pong: Extract<ServerMessage, { type: "connection:pong" }>, clientRecvTime: number) => void;
  /** Gọi khi trạng thái đổi; `detail` khi `closed` có thể là lỗi REST hoặc lý do trong `connection:closing`. */
  onStatus: (status: ConnStatus, detail?: string) => void;
}

const PING_MS = 1000;

/**
 * Kết nối WebSocket tới apps/world: xin connection token (REST) -> mở socket -> `space:join` -> nhận snapshot và delta.
 * Mọi frame là MessagePack nhị phân qua codec của protocol. Khi socket đóng mà server cho thử lại (hoặc rớt bất ngờ) thì xin token mới và vào lại với backoff; lỗi 401/403/404 từ API thì dừng hẳn.
 */
export class WorldClient {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private retryable = true;
  private retryAfterMs: number | undefined;
  private closingReason: string | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private spaceId: string,
    private events: WorldClientEvents,
  ) {}

  /** Bắt đầu kết nối. */
  start(): void {
    void this.connect();
  }

  /** Dừng hẳn: gửi `space:leave` nếu socket đang mở, đóng socket, không nối lại. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(frame({ type: "space:leave" }));
      } catch {
        // closing anyway
      }
    }
    ws?.close();
    this.events.onStatus("closed");
  }

  /** Gửi một message client->server; trả `false` nếu socket chưa mở. */
  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(frame(msg));
    return true;
  }

  /** Gửi `avatar:move` nhắm tới `tick` của server; `dx`, `dy` là -1, 0 hoặc 1. Trả `false` nếu socket chưa mở. */
  move(tick: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1): boolean {
    return this.send({ type: "avatar:move", tick, dx, dy });
  }

  /** Gửi `chat:send` vào kênh cả xóm (`space`) hoặc phòng đang đứng (`zone`). */
  chat(channel: "space" | "zone", text: string): void {
    this.send({ type: "chat:send", clientMsgId: crypto.randomUUID(), channel, text });
  }

  /** Gửi `zone:lock`: khoá phòng đang đứng, người ngoài phải xin vào. */
  lockZone(): void {
    this.send({ type: "zone:lock", clientMsgId: crypto.randomUUID() });
  }

  /** Gửi `zone:unlock`: mở khoá phòng đang đứng. */
  unlockZone(): void {
    this.send({ type: "zone:unlock", clientMsgId: crypto.randomUUID() });
  }

  /** Gửi `zone:knock`: xin vào phòng đang khoá `zoneId`. */
  knock(zoneId: string): void {
    this.send({ type: "zone:knock", clientMsgId: crypto.randomUUID(), zoneId });
  }

  /** Gửi `zone:cancel_knock`: huỷ lời xin vào đang chờ. */
  cancelKnock(zoneId: string): void {
    this.send({ type: "zone:cancel_knock", zoneId });
  }

  /** Gửi `zone:answer`: người trong phòng chấp nhận (`accept = true`) hoặc từ chối lời xin vào của `userId`. */
  answerKnock(userId: string, accept: boolean): void {
    this.send({ type: "zone:answer", clientMsgId: crypto.randomUUID(), userId, accept });
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    this.events.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    this.retryable = true;
    this.retryAfterMs = undefined;
    this.closingReason = undefined;
    let url: string;
    try {
      const t = await api.connectionToken(this.spaceId);
      const u = new URL(t.worldUrl);
      u.searchParams.set("token", t.connectionToken);
      url = u.toString();
    } catch (e) {
      // 401/403/404 from the API will not fix themselves
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403 || status === 404) {
        this.events.onStatus("closed", status === 404 ? "not_found" : "forbidden");
        return;
      }
      this.scheduleReconnect();
      return;
    }
    if (this.stopped) return;

    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      ws.send(frame({ type: "space:join", spaceId: this.spaceId, protocolVersion: PROTOCOL_VERSION }));
      this.sendPing();
    };
    ws.onmessage = (ev) => {
      if (!(ev.data instanceof ArrayBuffer)) return;
      const r = decodeServerMessage(ev.data);
      if (!r.ok) {
        console.warn("[world] bad frame", r.reason, r.type, r.issues);
        return;
      }
      const msg = r.message;
      if (msg.type === "space:snapshot") {
        this.attempt = 0;
        this.events.onStatus("open");
      } else if (msg.type === "connection:pong") {
        this.events.onPong(msg, performance.now());
        return;
      } else if (msg.type === "connection:closing") {
        this.retryable = msg.retryable;
        this.retryAfterMs = msg.retryAfterMs;
        this.closingReason = msg.reason;
      }
      this.events.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      clearInterval(this.pingTimer);
      if (this.stopped) return;
      if (!this.retryable) {
        this.events.onStatus("closed", this.closingReason ?? "not_retryable");
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      // onclose follows; nothing to add
    };
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.sendPing(), PING_MS);
  }

  private sendPing(): void {
    this.send({ type: "connection:ping", clientT: Math.round(performance.now()) });
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = reconnectDelay(this.attempt++, { retryAfterMs: this.retryAfterMs });
    this.events.onStatus("reconnecting");
    this.reconnectTimer = setTimeout(() => void this.connect(), delay);
  }
}
