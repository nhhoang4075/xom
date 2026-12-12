import type { Clock } from "@xom/core/ports/clock";
import type { MediaProvider } from "@xom/core/ports/media";
import { fullJitterDelay, mediaRevokeCutoffMs } from "@xom/core/rules";
import { type MediaRemovalInput, removeFromMediaRoom } from "@xom/services";
import type { Logger } from "./logger.ts";

export const REMOVAL_RETRY_BASE_MS = 500;
export const REMOVAL_RETRY_CAP_MS = 30_000;

export interface MediaRemovalsDeps {
  media: MediaProvider;
  log: Logger;
  clock: Clock;
  random: () => number;
  sleep: (ms: number) => Promise<unknown>;
  retrySleep: (ms: number) => Promise<unknown>;
}

export type MediaRemovalTarget = Omit<MediaRemovalInput, "atMs">;

interface Removal {
  target: MediaRemovalTarget;
  cutoffMs: number;
  firstRound: Promise<void>;
  inFlight: Promise<void>;
  failures: number;
  holds: number;
  finished: boolean;
}

const CUTOFF_WAITS = 3;

const keyOf = (userId: string, mediaRoom: string) => `${userId} ${mediaRoom}`;

const isPowerOfTwo = (n: number) => (n & (n - 1)) === 0;

export function createMediaRemovals(deps: MediaRemovalsDeps) {
  const { media, log, clock, random, sleep, retrySleep } = deps;
  const latest = new Map<string, Removal>();
  let stopped = false;

  const attempt = async (removal: Removal) => {
    if (removal.finished) return;
    const { mediaRoom, userId } = removal.target;
    const atMs = clock.now().getTime();
    removal.cutoffMs = mediaRevokeCutoffMs(atMs);
    try {
      await removeFromMediaRoom({ media }, { ...removal.target, atMs });
      if (removal.failures > 0)
        log.info(`media removal done after ${removal.failures} failures: ${mediaRoom}`);
      removal.finished = true;
    } catch (err) {
      removal.failures++;
      if (isPowerOfTwo(removal.failures))
        log.error(
          `media removal failed ${removal.failures} times, retrying: mediaRoom=${mediaRoom} participant=${userId}`,
          err,
        );
    }
  };

  const queueAttempt = (removal: Removal) => {
    removal.inFlight = removal.inFlight.then(() => attempt(removal));
    return removal.inFlight;
  };

  const retryUntilFinished = async (removal: Removal) => {
    await removal.firstRound;
    for (let retry = 0; !removal.finished && !stopped; retry++) {
      await retrySleep(
        fullJitterDelay(retry, { baseMs: REMOVAL_RETRY_BASE_MS, capMs: REMOVAL_RETRY_CAP_MS, random }),
      );
      if (!stopped && removal.holds === 0) await queueAttempt(removal);
    }
  };

  const remove = (target: MediaRemovalTarget): void => {
    const key = keyOf(target.userId, target.mediaRoom);
    const previous = latest.get(key);
    if (previous) previous.finished = true;
    const removal: Removal = {
      target,
      cutoffMs: 0,
      firstRound: Promise.resolve(),
      inFlight: previous?.inFlight ?? Promise.resolve(),
      failures: 0,
      holds: 0,
      finished: false,
    };
    queueAttempt(removal);
    removal.firstRound = queueAttempt(removal);
    latest.set(key, removal);
    void retryUntilFinished(removal).catch((err) => log.error("media removal retry stopped", err));
  };

  const waitUntil = async (atMs: number) => {
    for (let i = 0; i < CUTOFF_WAITS; i++) {
      const left = atMs - clock.now().getTime();
      if (left <= 0) return;
      await sleep(left);
    }
  };

  const hold = async (userId: string, mediaRoom: string) => {
    const key = keyOf(userId, mediaRoom);
    const removal = latest.get(key);
    if (removal) {
      removal.holds++;
      await removal.firstRound;
      await removal.inFlight;
      await waitUntil(removal.cutoffMs);
    }
    return {
      superseded: () => latest.get(key) !== removal,
      granted: () => {
        if (removal) removal.finished = true;
      },
      release: () => {
        if (removal) removal.holds--;
      },
    };
  };

  const idle = async () => {
    await Promise.all([...latest.values()].map((removal) => removal.firstRound));
  };

  const stop = () => {
    stopped = true;
    const unfinished = [...latest.values()].filter((removal) => !removal.finished).length;
    if (unfinished > 0) log.error(`stopped with ${unfinished} media removals still failing`);
  };

  return { remove, hold, idle, stop };
}

export type MediaRemovals = ReturnType<typeof createMediaRemovals>;
