import type { ServerMessage } from "@xom/protocol/realtime";

/** Hằng số: world nhớ `clientMsgId` của mỗi người dùng trong 5 phút (ms) để khử trùng (spec/04 §4). */
export const DEDUP_TTL_MS = 5 * 60_000;
/** Hằng số: số ack tối đa nhớ cho mỗi người dùng, để client lỗi không làm phình bộ nhớ. */
export const DEDUP_MAX_PER_USER = 256;

/** Message `message:acked` mà server trả khi đã nhận một message có `clientMsgId`. */
export type Ack = Extract<ServerMessage, { type: "message:acked" }>;

/**
 * Bộ nhớ LRU có giới hạn lưu ack theo (userId, clientMsgId) để khử trùng message gửi lại.
 * Chỉ ack thành công được nhớ, nên message bị từ chối (rate limit, không ở trong zone...) vẫn gửi lại được với cùng id.
 * TODO: chuyển sang Redis khi có nhiều tiến trình world (spec/04 §4).
 */
export class DedupCache {
  private readonly users = new Map<string, Map<string, { ack: Ack; at: number }>>();

  /** Lấy ack đã lưu cho `clientMsgId` của người dùng, hoặc `undefined` nếu chưa có hay đã quá `DEDUP_TTL_MS`; mỗi lần trúng sẽ làm mới vị trí LRU. */
  get(userId: string, clientMsgId: string, now: number): Ack | undefined {
    const m = this.users.get(userId);
    const hit = m?.get(clientMsgId);
    if (!m || !hit) return undefined;
    if (now - hit.at > DEDUP_TTL_MS) {
      m.delete(clientMsgId);
      return undefined;
    }
    // refresh LRU position
    m.delete(clientMsgId);
    m.set(clientMsgId, hit);
    return hit.ack;
  }

  /** Lưu ack vừa gửi lúc `now`; vượt `DEDUP_MAX_PER_USER` thì bỏ ack cũ nhất. */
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

  /** Xoá ack hết hạn và người dùng không còn gì (gọi từ vòng dọn dẹp mỗi giây trong tick). */
  sweep(now: number): void {
    for (const [userId, m] of this.users) {
      for (const [id, v] of m) if (now - v.at > DEDUP_TTL_MS) m.delete(id);
      if (m.size === 0) this.users.delete(userId);
    }
  }
}
