import { TICK_MS } from "#src/sim/movement.ts";

export const OFFSET_SAMPLE_WINDOW = 4;
export const SMOOTHING_GAIN = 0.3;
export const MAX_TICKS_PER_CHECK = 5;

export interface PongReading {
  clientT: number;
  t: number;
  tick: number;
}

export interface DueTicks {
  count: number;
  resync: boolean;
}

interface OffsetSample {
  rtt: number;
  offset: number;
}

const smooth = (current: number, sample: number) => current + (sample - current) * SMOOTHING_GAIN;

export class ClockSync {
  private offset: number | null = null;
  private tickPhase: number | null = null;
  private samples: OffsetSample[] = [];

  get hasOffset(): boolean {
    return this.offset !== null && this.tickPhase !== null;
  }

  reset(t: number, tick: number): void {
    this.samples = [];
    this.offset = null;
    this.tickPhase = t - tick * TICK_MS;
  }

  recordPong(pong: PongReading, clientRecvTime: number): void {
    const rtt = clientRecvTime - pong.clientT;
    this.samples.push({ rtt, offset: pong.t + rtt / 2 - clientRecvTime });
    if (this.samples.length > OFFSET_SAMPLE_WINDOW) this.samples.shift();
    const best = this.samples.reduce((a, b) => (b.rtt <= a.rtt ? b : a));
    this.offset = this.offset === null ? best.offset : smooth(this.offset, best.offset);
    this.recordTick(pong.t, pong.tick);
  }

  recordTick(t: number, tick: number): void {
    const phase = t - tick * TICK_MS;
    this.tickPhase = this.tickPhase === null ? phase : smooth(this.tickPhase, phase);
  }

  serverNow(clientNow: number): number {
    return clientNow + this.requireOffset();
  }

  tickTime(tick: number): number {
    return this.requirePhase() + tick * TICK_MS;
  }

  tickToRun(clientNow: number, lead: number): number {
    return Math.floor((this.serverNow(clientNow) - this.requirePhase()) / TICK_MS + lead);
  }

  dueTicks(clientNow: number, nextTick: number, lead: number): DueTicks {
    const latest = this.tickToRun(clientNow, lead);
    const count = Math.max(0, latest - nextTick + 1);
    return { count: Math.min(count, MAX_TICKS_PER_CHECK), resync: count > MAX_TICKS_PER_CHECK };
  }

  private requireOffset(): number {
    if (this.offset === null) throw new Error("clock offset is not measured yet");
    return this.offset;
  }

  private requirePhase(): number {
    if (this.tickPhase === null) throw new Error("tick phase is not measured yet");
    return this.tickPhase;
  }
}
