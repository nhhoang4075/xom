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
import { api } from "./api.ts";
import { reconnectDelay } from "./backoff.ts";

/** Encode with the protocol codec; the cast narrows the buffer type that DOM typings insist on. */
function frame(msg: ClientMessage): Uint8Array<ArrayBuffer> {
  return encodeClientMessage(msg) as Uint8Array<ArrayBuffer>;
}

export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface WorldClientEvents {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: ConnStatus, detail?: string) => void;
}

const PING_MS = 15_000;

export class WorldClient {
  private ws: WebSocket | null = null;
  private seq = 0;
  private attempt = 0;
  private stopped = false;
  private retryable = true;
  private retryAfterMs: number | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private spaceId: string,
    private events: WorldClientEvents,
  ) {}

  start(): void {
    void this.connect();
  }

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

  /** Send a client message; false when the socket is not open. */
  send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(frame(msg));
    return true;
  }

  move(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    this.send({ type: "avatar:move", seq: ++this.seq, dx, dy });
  }

  chat(channel: "space" | "zone", text: string): void {
    this.send({ type: "chat:send", clientMsgId: crypto.randomUUID(), channel, text });
  }

  lockZone(): void {
    this.send({ type: "zone:lock", clientMsgId: crypto.randomUUID() });
  }

  unlockZone(): void {
    this.send({ type: "zone:unlock", clientMsgId: crypto.randomUUID() });
  }

  knock(zoneId: string): void {
    this.send({ type: "zone:knock", clientMsgId: crypto.randomUUID(), zoneId });
  }

  cancelKnock(zoneId: string): void {
    this.send({ type: "zone:cancel_knock", zoneId });
  }

  answerKnock(userId: string, accept: boolean): void {
    this.send({ type: "zone:answer", clientMsgId: crypto.randomUUID(), userId, accept });
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    this.events.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    this.retryable = true;
    this.retryAfterMs = undefined;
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
    this.seq = 0;
    ws.onopen = () => {
      ws.send(frame({ type: "space:join", spaceId: this.spaceId, protocolVersion: PROTOCOL_VERSION }));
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
      } else if (msg.type === "connection:closing") {
        this.retryable = msg.retryable;
        this.retryAfterMs = msg.retryAfterMs;
      }
      this.events.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      clearInterval(this.pingTimer);
      if (this.stopped) return;
      if (!this.retryable) {
        this.events.onStatus("closed", "not_retryable");
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      // onclose follows; nothing to add
    };
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.send({ type: "connection:ping", clientT: Date.now() }), PING_MS);
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = reconnectDelay(this.attempt++, { retryAfterMs: this.retryAfterMs });
    this.events.onStatus("reconnecting");
    this.reconnectTimer = setTimeout(() => void this.connect(), delay);
  }
}
