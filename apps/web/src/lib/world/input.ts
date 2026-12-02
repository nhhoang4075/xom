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

export class HeldKeys {
  private keys = new Set<string>();

  press(key: string): void {
    this.keys.add(key);
  }

  release(key: string): void {
    this.keys.delete(key);
  }

  releaseAll(): void {
    this.keys.clear();
  }

  intent(): Intent {
    return intentFromKeys(this.keys);
  }
}
