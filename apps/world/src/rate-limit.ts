import { messageDefByType } from "@xom/protocol/realtime";

/** Heavy abuse: more than this many times the limit within `ABUSE_WINDOW_MS` closes the connection (spec/04 §5). */
export const ABUSE_FACTOR = 5;
export const ABUSE_WINDOW_MS = 10_000;
/** Frames that fail decoding (garbage, unknown type, bad schema) tolerated per window before closing. */
export const MAX_INVALID_PER_WINDOW = 30;

export type RateVerdict = { kind: "ok" } | { kind: "limited"; retryAfterMs: number } | { kind: "abuse" };

/**
 * Per-connection sliding-window limiter driven by the `rate` of each C->S message in @xom/protocol.
 * Memory is bounded by the abuse threshold: past it the connection is closed.
 */
export class ConnectionLimiter {
  private readonly accepted = new Map<string, number[]>();
  private readonly attempts = new Map<string, number[]>();
  private invalid: number[] = [];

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

  /** Returns true when the connection has sent too much undecodable data. */
  noteInvalid(now: number): boolean {
    this.invalid = this.invalid.filter((t) => now - t < ABUSE_WINDOW_MS);
    this.invalid.push(now);
    return this.invalid.length > MAX_INVALID_PER_WINDOW;
  }
}
