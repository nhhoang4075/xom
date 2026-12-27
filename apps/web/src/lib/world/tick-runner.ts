import type { ClockSync, LeadController, MoveCommand } from "@xom/core/sim";
import type { Intent } from "#src/lib/world/input.ts";

export const STOP_REPEAT_TICKS = 3;

export interface SentMove extends Intent {
  tick: number;
}

export interface TickRunnerPorts {
  clock: Pick<ClockSync, "hasOffset" | "tickToRun" | "dueTicks">;
  lead: Pick<LeadController, "lead">;
  intent: () => Intent;
  send: (move: SentMove) => boolean;
  record: (tick: number, input: MoveCommand | null, now: number) => void;
}

const isMoving = (intent: Intent): boolean => intent.dx !== 0 || intent.dy !== 0;

export class TickRunner {
  private nextTick: number | null = null;
  private stopsOwed = 0;

  constructor(private ports: TickRunnerPorts) {}

  resync(): void {
    this.nextTick = null;
    this.stopsOwed = 0;
  }

  run(now: number): void {
    if (!this.ports.clock.hasOffset) return;
    const lead = this.ports.lead.lead;
    if (this.nextTick === null) this.nextTick = this.ports.clock.tickToRun(now, lead);
    const due = this.ports.clock.dueTicks(now, this.nextTick, lead);
    if (due.resync) {
      this.nextTick = this.ports.clock.tickToRun(now, lead);
      return;
    }
    for (let i = 0; i < due.count; i++) this.runTick(this.nextTick + i, now);
    this.nextTick += due.count;
  }

  private runTick(tick: number, now: number): void {
    const move = this.moveFor(tick);
    const sent = move !== null && this.ports.send(move);
    this.ports.record(tick, sent ? { dx: move.dx, dy: move.dy } : null, now);
  }

  private moveFor(tick: number): SentMove | null {
    const intent = this.ports.intent();
    if (isMoving(intent)) {
      this.stopsOwed = STOP_REPEAT_TICKS;
      return { tick, dx: intent.dx, dy: intent.dy };
    }
    if (this.stopsOwed === 0) return null;
    this.stopsOwed -= 1;
    return { tick, dx: 0, dy: 0 };
  }
}
