import { SECOND_MS } from "@xom/core/rules";
import {
  type ClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  type ServerMessage,
} from "@xom/protocol";
import { MAX_CLIENT_FRAME_BYTES } from "@xom/protocol/codec";
import type { EmoteKey } from "@xom/world-view/emote";
import { api } from "#src/lib/api/endpoints.ts";
import { AckQueue, isAckable } from "#src/lib/world/ack-queue.ts";
import { reconnectDelay } from "#src/lib/world/backoff.ts";
import type { ClientPresenceState } from "#src/lib/world/idle-presence.ts";

function frame(msg: ClientMessage): Uint8Array<ArrayBuffer> {
  return encodeClientMessage(msg) as Uint8Array<ArrayBuffer>;
}

export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed";

export interface WorldClientEvents {
  onMessage: (msg: ServerMessage) => void;
  onPong: (pong: Extract<ServerMessage, { type: "connection:pong" }>, clientRecvTime: number) => void;
  onStatus: (status: ConnStatus, detail?: string) => void;
}

export interface WorldClientOptions {
  now?: () => number;
}

const PING_MS = 1000;

export class WorldClient {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private joined = false;
  private hasJoinedOnce = false;
  private retryable = true;
  private retryAfterMs: number | undefined;
  private closingReason: string | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private presenceTimer: ReturnType<typeof setTimeout> | undefined;
  private nextPresenceAt = 0;
  private desiredPresence: ClientPresenceState | undefined;
  private readonly ackQueue = new AckQueue();
  private readonly now: () => number;
  private generation = 0;

  constructor(
    private spaceId: string,
    private events: WorldClientEvents,
    options?: WorldClientOptions,
  ) {
    this.now = options?.now ?? (() => performance.now());
  }

  get pendingAckCount(): number {
    return this.ackQueue.size;
  }

  start(): void {
    if (!this.stopped && this.generation > 0) return;
    this.stopped = false;
    this.attempt = 0;
    const generation = ++this.generation;
    void this.connect(generation);
  }

  stop({ leave = true }: { leave?: boolean } = {}): void {
    if (this.stopped) return;
    this.stopped = true;
    this.generation++;
    this.joined = false;
    this.clearPresence();
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null;
    if (leave && ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(frame({ type: "space:leave" }));
      } catch {
        this.ws = null;
      }
    }
    ws?.close();
    this.events.onStatus("closed");
  }

  send(msg: ClientMessage): boolean {
    if (isAckable(msg)) {
      const canSendNow = this.joined && this.ws?.readyState === WebSocket.OPEN;
      this.ackQueue.enqueue(msg, canSendNow ? this.now() : null);
      if (!canSendNow) return false;
      this.sendRaw(msg);
      return true;
    }
    return this.sendRaw(msg);
  }

  move(tick: number, dx: -1 | 0 | 1, dy: -1 | 0 | 1): boolean {
    if (!this.joined) return false;
    return this.send({ type: "avatar:move", tick, dx, dy });
  }

  emote(emoteKey: EmoteKey): boolean {
    return this.send({ type: "emote:send", emoteKey });
  }

  setPresence(state: ClientPresenceState): boolean {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.desiredPresence = state;
    clearTimeout(this.presenceTimer);
    this.presenceTimer = undefined;
    const now = this.now();
    if (now < this.nextPresenceAt) {
      this.presenceTimer = setTimeout(() => this.setPresence(state), Math.ceil(this.nextPresenceAt - now));
      return false;
    }
    this.nextPresenceAt = now + SECOND_MS;
    return this.send({ type: "presence:set", state });
  }

  private clearPresence(): void {
    clearTimeout(this.presenceTimer);
    this.presenceTimer = undefined;
    this.nextPresenceAt = 0;
    this.desiredPresence = undefined;
  }

  unstuck(clientMsgId = crypto.randomUUID()): boolean {
    if (!this.joined) return false;
    return this.send({ type: "avatar:unstuck", clientMsgId });
  }

  chat(
    channel: "space" | "zone",
    text: string,
    mentions: readonly string[] = [],
    mentionAll = false,
    fileIds: readonly string[] = [],
    chatImageIds: readonly string[] = [],
  ): string | null {
    if (
      (fileIds.length > 0 || chatImageIds.length > 0) &&
      (!this.joined || this.ws?.readyState !== WebSocket.OPEN)
    )
      return null;
    const clientMsgId = crypto.randomUUID();
    const msg = {
      type: "chat:send" as const,
      clientMsgId,
      channel,
      text,
      ...(mentions.length > 0 ? { mentions: [...mentions] } : {}),
      ...(mentionAll ? { mentionAll: true } : {}),
      ...(fileIds.length ? { fileIds: [...fileIds] } : {}),
      ...(chatImageIds.length ? { chatImageIds: [...chatImageIds] } : {}),
    };
    if (frame(msg).byteLength > MAX_CLIENT_FRAME_BYTES) return null;
    this.send(msg);
    return clientMsgId;
  }

  dm(toUserId: string, text: string, clientMsgId: string, chatImageIds: readonly string[] = []): boolean {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return false;
    const msg = {
      type: "chat:send" as const,
      clientMsgId,
      channel: "dm" as const,
      toUserId,
      text,
      ...(chatImageIds.length ? { chatImageIds: [...chatImageIds] } : {}),
    };
    if (frame(msg).byteLength > MAX_CLIENT_FRAME_BYTES) return false;
    return this.send(msg);
  }

  lockZone(): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "zone:lock", clientMsgId });
    return clientMsgId;
  }

  unlockZone(zoneId?: string): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "zone:unlock", clientMsgId, ...(zoneId === undefined ? {} : { zoneId }) });
    return clientMsgId;
  }

  startRhythm(rhythm: "25_5" | "50_10"): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "rhythm:start", clientMsgId, rhythm });
    return clientMsgId;
  }

  stopRhythm(): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "rhythm:stop", clientMsgId });
    return clientMsgId;
  }

  joinRhythm(): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "rhythm:join", clientMsgId });
    return clientMsgId;
  }

  leaveRhythm(): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "rhythm:leave", clientMsgId });
    return clientMsgId;
  }

  answerRecording(recordingId: string, accept: boolean): boolean {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return false;
    return this.send({ type: "recorder:consent", clientMsgId: crypto.randomUUID(), recordingId, accept });
  }

  requestRecording(spaceItemId: string): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "recorder:request", clientMsgId, spaceItemId });
    return clientMsgId;
  }

  stopRecording(spaceItemId: string): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "recorder:stop", clientMsgId, spaceItemId });
    return clientMsgId;
  }

  knock(zoneId: string): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "zone:knock", clientMsgId, zoneId });
    return clientMsgId;
  }

  cancelKnock(zoneId: string): void {
    this.send({ type: "zone:cancel_knock", zoneId });
  }

  answerKnock(userId: string, accept: boolean): string {
    const clientMsgId = crypto.randomUUID();
    this.send({ type: "zone:answer", clientMsgId, userId, accept });
    return clientMsgId;
  }

  flushDueAcks(): void {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return;
    for (const msg of this.ackQueue.due(this.now())) this.sendRaw(msg);
  }

  private sendRaw(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(frame(msg));
    return true;
  }

  private async connect(generation: number): Promise<void> {
    if (this.stopped || generation !== this.generation) return;
    this.events.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    this.joined = false;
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
      if (this.stopped || generation !== this.generation) return;
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403 || status === 404) {
        this.ackQueue.clear();
        this.events.onStatus("closed", status === 404 ? "not_found" : "forbidden");
        return;
      }
      this.scheduleReconnect(generation);
      return;
    }
    if (this.stopped || generation !== this.generation) return;

    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.onopen = () => {
      if (this.stopped || generation !== this.generation) return;
      ws.send(frame({ type: "space:join", spaceId: this.spaceId, protocolVersion: PROTOCOL_VERSION }));
      this.sendPing();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this.sendPing();
        this.flushDueAcks();
      }, PING_MS);
    };
    ws.onmessage = (ev) => {
      if (this.stopped || generation !== this.generation) return;
      if (!(ev.data instanceof ArrayBuffer)) return;
      const r = decodeServerMessage(ev.data);
      if (!r.ok) {
        console.warn("[world] bad frame", r.reason, r.type, r.issues);
        return;
      }
      const msg = r.message;
      if (msg.type === "space:snapshot") {
        this.attempt = 0;
        this.joined = true;
        const reconnected = this.hasJoinedOnce;
        this.hasJoinedOnce = true;
        this.events.onStatus("open");
        this.events.onMessage(msg);
        const toSend = reconnected
          ? this.ackQueue.allForReconnect(this.now())
          : this.ackQueue.unsent(this.now());
        for (const pending of toSend) this.sendRaw(pending);
        return;
      }
      if (msg.type === "connection:pong") {
        this.events.onPong(msg, this.now());
        return;
      }
      if (msg.type === "connection:closing") {
        this.retryable = msg.retryable;
        this.retryAfterMs = msg.retryAfterMs;
        this.closingReason = msg.reason;
      } else if (msg.type === "message:acked") {
        this.ackQueue.resolve(msg.clientMsgId);
      } else if (
        msg.type === "message:rejected" &&
        msg.refType === "presence:set" &&
        msg.code === "rate_limited" &&
        msg.retryAfterMs !== undefined &&
        this.desiredPresence
      ) {
        this.nextPresenceAt = Math.max(this.nextPresenceAt, this.now() + msg.retryAfterMs);
        this.setPresence(this.desiredPresence);
      } else if (msg.type === "message:rejected" && msg.clientMsgId) {
        this.ackQueue.resolve(msg.clientMsgId);
      }
      this.events.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws || generation !== this.generation) return;
      this.ws = null;
      this.joined = false;
      this.clearPresence();
      clearInterval(this.pingTimer);
      if (this.stopped) return;
      if (!this.retryable) {
        this.ackQueue.clear();
        this.events.onStatus("closed", this.closingReason ?? "not_retryable");
        return;
      }
      this.scheduleReconnect(generation);
    };
    ws.onerror = () => {};
  }

  private sendPing(): void {
    this.sendRaw({ type: "connection:ping", clientT: Math.round(this.now()) });
  }

  private scheduleReconnect(generation: number): void {
    if (this.stopped || generation !== this.generation) return;
    const delay = reconnectDelay(this.attempt++, { retryAfterMs: this.retryAfterMs });
    this.events.onStatus("reconnecting");
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect(generation);
    }, delay);
  }
}
