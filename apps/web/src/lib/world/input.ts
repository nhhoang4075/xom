/**
 * Keyboard → movement intents. The server keeps an intent alive for 300 ms, so while a key is held we resend
 * every REPEAT_MS (100 ms, well under the TTL, under the 20/s rate limit). A direction change is sent at once.
 */

/** Hằng số: khoảng cách tối thiểu giữa hai lần gửi (ms); 50 ms = tối đa 20 `avatar:move` mỗi giây (spec/04 §3, giới hạn của world). */
export const MIN_SEND_GAP_MS = 50;

/** Hằng số: chu kỳ gửi lại hướng đi khi giữ phím (ms). */
export const REPEAT_MS = 100;

const KEY_DIRS: Record<string, "up" | "down" | "left" | "right"> = {
  w: "up",
  arrowup: "up",
  s: "down",
  arrowdown: "down",
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
};

/** Physical keys (`KeyboardEvent.code`) that move the avatar, mapped to the names used by {@link intentFromKeys}. `code` is used, not `key`, because with an IME (Vietnamese Telex) `key` differs between keydown and keyup ("Process", "đ"), which leaves a key stuck as held. */
const CODE_KEYS: Record<string, string> = {
  KeyW: "w",
  ArrowUp: "arrowup",
  KeyS: "s",
  ArrowDown: "arrowdown",
  KeyA: "a",
  ArrowLeft: "arrowleft",
  KeyD: "d",
  ArrowRight: "arrowright",
};

/** Maps `KeyboardEvent.code` to a movement key name (WASD or arrows), or `null` if it is not a movement key. */
export function moveKey(code: string): string | null {
  return CODE_KEYS[code] ?? null;
}

/** Ý định di chuyển gửi cho server (`avatar:move`): `dx`, `dy` là -1, 0 hoặc 1; server mới là bên tính vị trí. */
export interface Intent {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
}

/** Gộp các phím đang giữ thành một {@link Intent}; hai phím ngược chiều triệt tiêu nhau như hầu hết game. */
export function intentFromKeys(keys: Iterable<string>): Intent {
  let dx = 0;
  let dy = 0;
  for (const k of keys) {
    const d = KEY_DIRS[k];
    if (d === "left") dx -= 1;
    else if (d === "right") dx += 1;
    else if (d === "up") dy -= 1;
    else if (d === "down") dy += 1;
  }
  return { dx: Math.sign(dx) as Intent["dx"], dy: Math.sign(dy) as Intent["dy"] };
}

/** Biến việc nhấn/nhả phím thành các `Intent` gửi cho server. Gửi ngay khi đổi hướng, và gửi lại mỗi `repeatMs` khi đang giữ phím (server giữ ý định 300 ms). */
export class InputRepeater {
  private keys = new Set<string>();
  private sent: Intent = { dx: 0, dy: 0 };
  private lastSentAt = Number.NEGATIVE_INFINITY;
  /** A change arrived inside the minimum gap; the latest direction is sent when the gap ends. */
  private deferred = false;

  constructor(
    private send: (intent: Intent) => void,
    private repeatMs = REPEAT_MS,
  ) {}

  /** Ghi nhận phím được nhấn (đã qua {@link moveKey}) lúc `now` (ms). */
  press(key: string, now: number): void {
    this.keys.add(key);
    this.update(now);
  }

  /** Ghi nhận phím được nhả lúc `now` (ms). */
  release(key: string, now: number): void {
    this.keys.delete(key);
    this.update(now);
  }

  /** Mất focus cửa sổ hoặc trang bị ẩn: nhả hết phím để avatar dừng. */
  releaseAll(now: number): void {
    this.keys.clear();
    this.update(now);
  }

  /** Gọi từ bộ hẹn giờ (khoảng 50 ms một lần): gửi lại hướng đang giữ khi sắp hết hạn bên server. */
  tick(now: number): void {
    const cur = intentFromKeys(this.keys);
    if (this.deferred) {
      if (now - this.lastSentAt < MIN_SEND_GAP_MS) return;
      this.deferred = false;
      if (cur.dx !== this.sent.dx || cur.dy !== this.sent.dy) {
        this.emit(cur, now);
        return;
      }
    }
    if (cur.dx === 0 && cur.dy === 0) return;
    if (now - this.lastSentAt >= this.repeatMs) this.emit(cur, now);
  }

  private update(now: number): void {
    const cur = intentFromKeys(this.keys);
    if (cur.dx !== this.sent.dx || cur.dy !== this.sent.dy) this.emit(cur, now);
  }

  private emit(intent: Intent, now: number): void {
    if (now - this.lastSentAt < MIN_SEND_GAP_MS) {
      this.deferred = true;
      return;
    }
    this.sent = intent;
    this.lastSentAt = now;
    this.send(intent);
  }
}
