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

export function moveKey(code: string): string | null {
  return CODE_KEYS[code] ?? null;
}

export interface Intent {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
}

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

export function steer(keys: Intent, autoWalk: { cancel(): void; next(): Intent }): Intent {
  if (keys.dx === 0 && keys.dy === 0) return autoWalk.next();
  autoWalk.cancel();
  return keys;
}
