import { DEDUP_TTL_MS } from "@xom/core/rules";
import type { ServerMessage } from "@xom/protocol/realtime";

export const DEDUP_MAX_PER_USER = 256;

export type Ack = Extract<ServerMessage, { type: "message:acked" }>;

export class DedupCache {
  private readonly users = new Map<string, Map<string, { ack: Ack; at: number }>>();

  get(userId: string, clientMsgId: string, now: number): Ack | undefined {
    const m = this.users.get(userId);
    const hit = m?.get(clientMsgId);
    if (!m || !hit) return undefined;
    if (now - hit.at > DEDUP_TTL_MS) {
      m.delete(clientMsgId);
      return undefined;
    }
    m.delete(clientMsgId);
    m.set(clientMsgId, hit);
    return hit.ack;
  }

  set(userId: string, ack: Ack, now: number): void {
    let m = this.users.get(userId);
    if (!m) {
      m = new Map();
      this.users.set(userId, m);
    }
    m.delete(ack.clientMsgId);
    m.set(ack.clientMsgId, { ack, at: now });
    while (m.size > DEDUP_MAX_PER_USER) {
      const oldest = m.keys().next().value;
      if (oldest === undefined) break;
      m.delete(oldest);
    }
  }

  sweep(now: number): void {
    for (const [userId, m] of this.users) {
      for (const [id, v] of m) if (now - v.at > DEDUP_TTL_MS) m.delete(id);
      if (m.size === 0) this.users.delete(userId);
    }
  }
}
