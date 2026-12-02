export const TEXTURE_IDLE_MS = 60_000;

interface Slot {
  refs: number;
  idleSince: number | null;
}

export class TextureRegistry {
  private readonly slots = new Map<string, Slot>();

  constructor(
    private readonly idleMs: number,
    private readonly onExpire: (key: string) => void,
  ) {}

  add(key: string, now: number): void {
    this.slots.set(key, { refs: 0, idleSince: now });
  }

  has(key: string): boolean {
    return this.slots.has(key);
  }

  refs(key: string): number {
    return this.slots.get(key)?.refs ?? 0;
  }

  acquire(key: string): void {
    const slot = this.slots.get(key);
    if (!slot) return;
    slot.refs++;
    slot.idleSince = null;
  }

  release(key: string, now: number): void {
    const slot = this.slots.get(key);
    if (!slot || slot.refs === 0) return;
    slot.refs--;
    if (slot.refs === 0) slot.idleSince = now;
  }

  sweep(now: number): string[] {
    const expired: string[] = [];
    for (const [key, slot] of this.slots)
      if (slot.refs === 0 && slot.idleSince !== null && now - slot.idleSince >= this.idleMs)
        expired.push(key);
    for (const key of expired) {
      this.slots.delete(key);
      this.onExpire(key);
    }
    return expired;
  }
}
