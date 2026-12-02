export const MAX_LATE_TICKS = 5;

export interface TickSchedulerOptions {
  tickMs: number;
  now: () => number;
  setTimer: (callback: () => void, delayMs: number) => unknown;
  clearTimer: (handle: unknown) => void;
  onTick: () => void;
  maxLateTicks?: number;
}

export interface TickScheduler {
  start: () => void;
  stop: () => void;
}

export function createTickScheduler(options: TickSchedulerOptions): TickScheduler {
  const { tickMs, now, setTimer, clearTimer, onTick } = options;
  const maxLateMs = (options.maxLateTicks ?? MAX_LATE_TICKS) * tickMs;
  let startTime = 0;
  let ordinal = 0;
  let handle: unknown;
  let running = false;

  const dueTime = () => startTime + ordinal * tickMs;

  const schedule = () => {
    handle = setTimer(run, Math.max(0, dueTime() - now()));
  };

  const run = () => {
    if (!running) return;
    const current = now();
    if (current - dueTime() > maxLateMs) {
      startTime = current;
      ordinal = 0;
    }
    onTick();
    ordinal += 1;
    if (running) schedule();
  };

  return {
    start() {
      if (running) return;
      running = true;
      startTime = now();
      ordinal = 1;
      schedule();
    },
    stop() {
      running = false;
      if (handle !== undefined) clearTimer(handle);
      handle = undefined;
    },
  };
}
