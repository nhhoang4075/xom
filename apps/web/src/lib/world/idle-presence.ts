export const IDLE_AWAY_MS = 10 * 60_000;

export type ClientPresenceState = "online" | "away" | "busy";

export class IdlePresence {
  private state: ClientPresenceState = "online";
  private lastActivityAt: number;

  constructor(now: number) {
    this.lastActivityAt = now;
  }

  get current(): ClientPresenceState {
    return this.state;
  }

  recordActivity(now: number): "online" | null {
    this.lastActivityAt = now;
    if (this.state !== "away") return null;
    this.state = "online";
    return "online";
  }

  check(now: number): "away" | null {
    if (this.state !== "online") return null;
    if (now - this.lastActivityAt <= IDLE_AWAY_MS) return null;
    this.state = "away";
    return "away";
  }

  setManual(next: "online" | "busy", now: number): void {
    this.state = next;
    if (next === "online") this.lastActivityAt = now;
  }

  reset(now: number): void {
    this.state = "online";
    this.lastActivityAt = now;
  }
}
