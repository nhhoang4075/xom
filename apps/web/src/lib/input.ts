/**
 * Keyboard → movement intents. The server keeps an intent alive for 300 ms, so while a key is held we resend
 * every REPEAT_MS (100 ms, well under the TTL, under the 20/s rate limit). A direction change is sent at once.
 */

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

/** Movement key for a KeyboardEvent.key, or null if it is not one. */
export function moveKey(key: string): string | null {
  const k = key.toLowerCase();
  return k in KEY_DIRS ? k : null;
}

export interface Intent {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
}

/** Opposite keys cancel out, like most games. */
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

export class InputRepeater {
  private keys = new Set<string>();
  private sent: Intent = { dx: 0, dy: 0 };
  private lastSentAt = Number.NEGATIVE_INFINITY;

  constructor(
    private send: (intent: Intent) => void,
    private repeatMs = REPEAT_MS,
  ) {}

  press(key: string, now: number): void {
    this.keys.add(key);
    this.update(now);
  }

  release(key: string, now: number): void {
    this.keys.delete(key);
    this.update(now);
  }

  /** Window lost focus or the page is hidden: stop. */
  releaseAll(now: number): void {
    this.keys.clear();
    this.update(now);
  }

  /** Call from a timer (every ~50 ms). Resends the held direction when it is about to expire on the server. */
  tick(now: number): void {
    const cur = intentFromKeys(this.keys);
    if (cur.dx === 0 && cur.dy === 0) return;
    if (now - this.lastSentAt >= this.repeatMs) this.emit(cur, now);
  }

  private update(now: number): void {
    const cur = intentFromKeys(this.keys);
    if (cur.dx !== this.sent.dx || cur.dy !== this.sent.dy) this.emit(cur, now);
  }

  private emit(intent: Intent, now: number): void {
    this.sent = intent;
    this.lastSentAt = now;
    this.send(intent);
  }
}
