import type { ClientMessage } from "@xom/protocol";

export const ACK_RESEND_MS = 5_000;

export type AckableClientMessage = Extract<ClientMessage, { clientMsgId: string }>;

export function isAckable(msg: ClientMessage): msg is AckableClientMessage {
  return "clientMsgId" in msg && typeof msg.clientMsgId === "string";
}

interface PendingEntry {
  msg: AckableClientMessage;
  lastSentAt: number | null;
}

export class AckQueue {
  private readonly entries = new Map<string, PendingEntry>();

  get size(): number {
    return this.entries.size;
  }

  has(clientMsgId: string): boolean {
    return this.entries.has(clientMsgId);
  }

  enqueue(msg: AckableClientMessage, sentAt: number | null): void {
    this.entries.set(msg.clientMsgId, { msg, lastSentAt: sentAt });
  }

  resolve(clientMsgId: string): AckableClientMessage | undefined {
    const entry = this.entries.get(clientMsgId);
    if (!entry) return undefined;
    this.entries.delete(clientMsgId);
    return entry.msg;
  }

  due(now: number): AckableClientMessage[] {
    const out: AckableClientMessage[] = [];
    for (const entry of this.entries.values()) {
      if (entry.lastSentAt === null || now - entry.lastSentAt >= ACK_RESEND_MS) {
        entry.lastSentAt = now;
        out.push(entry.msg);
      }
    }
    return out;
  }

  allForReconnect(now: number): AckableClientMessage[] {
    const out: AckableClientMessage[] = [];
    for (const entry of this.entries.values()) {
      entry.lastSentAt = now;
      out.push(entry.msg);
    }
    return out;
  }

  unsent(now: number): AckableClientMessage[] {
    const out: AckableClientMessage[] = [];
    for (const entry of this.entries.values()) {
      if (entry.lastSentAt === null) {
        entry.lastSentAt = now;
        out.push(entry.msg);
      }
    }
    return out;
  }

  clear(): void {
    this.entries.clear();
  }
}
