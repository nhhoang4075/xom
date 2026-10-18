import { messageDefByType } from "@xom/protocol/realtime";

/** Hằng số: gửi quá `ABUSE_FACTOR` lần mức cho phép trong `ABUSE_WINDOW_MS` bị coi là lạm dụng nặng và world đóng connection (spec/04 §5). */
export const ABUSE_FACTOR = 5;
/** Hằng số: độ dài cửa sổ (ms) để đếm lạm dụng nặng và frame lỗi, xem {@link ABUSE_FACTOR}. */
export const ABUSE_WINDOW_MS = 10_000;
/** Hằng số: số frame không giải mã được (rác, `type` lạ, sai schema) chịu được trong mỗi `ABUSE_WINDOW_MS` trước khi đóng connection. */
export const MAX_INVALID_PER_WINDOW = 30;

/**
 * Kết quả của {@link ConnectionLimiter.check}.
 * - `ok`: cho xử lý message
 * - `limited`: vượt rate, trả `message:rejected` kèm `retryAfterMs` (ms nên chờ)
 * - `abuse`: lạm dụng nặng, đóng connection
 */
export type RateVerdict = { kind: "ok" } | { kind: "limited"; retryAfterMs: number } | { kind: "abuse" };

/**
 * Bộ giới hạn tốc độ theo cửa sổ trượt cho một connection, dùng `rate` khai báo cho từng message client->server trong `@xom/protocol`.
 * Bộ nhớ bị chặn bởi ngưỡng lạm dụng: vượt ngưỡng thì connection bị đóng.
 */
export class ConnectionLimiter {
  private readonly accepted = new Map<string, number[]>();
  private readonly attempts = new Map<string, number[]>();
  private invalid: number[] = [];

  /** Kiểm tra một message loại `type` nhận lúc `now` (epoch ms); message không có `rate` luôn `ok`. */
  check(type: string, now: number): RateVerdict {
    const rate = messageDefByType.get(type)?.rate;
    if (!rate) return { kind: "ok" };

    const tries = (this.attempts.get(type) ?? []).filter((t) => now - t < ABUSE_WINDOW_MS);
    tries.push(now);
    this.attempts.set(type, tries);
    const allowedInWindow = Math.max(rate.max, Math.ceil((rate.max * ABUSE_WINDOW_MS) / rate.perMs));
    if (tries.length > ABUSE_FACTOR * allowedInWindow) return { kind: "abuse" };

    const list = (this.accepted.get(type) ?? []).filter((t) => now - t < rate.perMs);
    if (list.length >= rate.max) {
      this.accepted.set(type, list);
      const oldest = list[0] ?? now;
      return { kind: "limited", retryAfterMs: Math.max(1, rate.perMs - (now - oldest)) };
    }
    list.push(now);
    this.accepted.set(type, list);
    return { kind: "ok" };
  }

  /** Ghi nhận một frame không giải mã được lúc `now`; trả `true` khi connection đã gửi quá nhiều dữ liệu hỏng và nên bị đóng. */
  noteInvalid(now: number): boolean {
    this.invalid = this.invalid.filter((t) => now - t < ABUSE_WINDOW_MS);
    this.invalid.push(now);
    return this.invalid.length > MAX_INVALID_PER_WINDOW;
  }
}
