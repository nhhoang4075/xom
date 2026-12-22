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
  completion: Promise<boolean>;
  resolveCompletion: (confirmed: boolean) => void;
  failures: number;
  holds: number;
  finished: boolean;
  confirmed: boolean;
}

const CUTOFF_WAITS = 3;

const keyOf = (userId: string, mediaRoom: string) => `${userId} ${mediaRoom}`;

const isPowerOfTwo = (n: number) => (n & (n - 1)) === 0;

export function createMediaRemovals(deps: MediaRemovalsDeps) {
  const { media, log, clock, random, sleep, retrySleep } = deps;
  const latest = new Map<string, Removal>();
  let stopped = false;

  const finish = (removal: Removal, confirmed: boolean) => {
    if (removal.finished) return;
    removal.finished = true;
    removal.confirmed = confirmed;
    removal.resolveCompletion(confirmed);
  };

  const attempt = async (removal: Removal) => {
    if (removal.finished) return;
    const { mediaRoom, userId } = removal.target;
    const atMs = clock.now().getTime();
    removal.cutoffMs = mediaRevokeCutoffMs(atMs);
    try {
      await removeFromMediaRoom({ media }, { ...removal.target, atMs });
      if (removal.failures > 0)
        log.info(`media removal done after ${removal.failures} failures: ${mediaRoom}`);
      finish(removal, true);
    } catch (err) {
      if (removal.finished) return;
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

  const remove = (target: MediaRemovalTarget): Promise<boolean> => {
    const key = keyOf(target.userId, target.mediaRoom);
    const previous = latest.get(key);
    if (previous) finish(previous, false);
    const completion = Promise.withResolvers<boolean>();
    const removal: Removal = {
      target,
      cutoffMs: 0,
      firstRound: Promise.resolve(),
      inFlight: previous?.inFlight ?? Promise.resolve(),
      completion: completion.promise,
      resolveCompletion: completion.resolve,
      failures: 0,
      holds: 0,
      finished: false,
      confirmed: false,
    };
    queueAttempt(removal);
    removal.firstRound = queueAttempt(removal);
    latest.set(key, removal);
    void retryUntilFinished(removal).catch((err) => log.error("media removal retry stopped", err));
    return removal.completion;
  };

  const confirmRoomRemovals = async (
    mediaRoom: string,
    userIds: readonly string[],
    timeoutMs: number,
  ): Promise<boolean> => {
    const completions = new Map<string, Promise<boolean>>();
    for (const removal of latest.values()) {
      if (removal.target.mediaRoom === mediaRoom && !removal.finished)
        completions.set(keyOf(removal.target.userId, mediaRoom), removal.completion);
    }
    for (const userId of userIds) {
      const key = keyOf(userId, mediaRoom);
      if (completions.has(key)) continue;
      const removal = latest.get(key);
      if (removal?.confirmed) {
        completions.set(key, Promise.resolve(true));
      } else if (removal && !removal.finished) {
        completions.set(key, removal.completion);
      } else if (stopped) {
        completions.set(key, Promise.resolve(false));
      } else {
        completions.set(key, remove({ mediaRoom, userId }));
      }
    }
    if (completions.size === 0) return true;
    const allRemoved = Promise.all(completions.values()).then((results) => results.every(Boolean));
    const timedOut = sleep(timeoutMs).then(() => false);
    return Promise.race([allRemoved, timedOut]);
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
        if (removal) finish(removal, false);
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
    for (const removal of latest.values()) finish(removal, false);
    if (unfinished > 0) log.error(`stopped with ${unfinished} media removals still failing`);
  };

  return { remove, confirmRoomRemovals, hold, idle, stop };
}

export type MediaRemovals = ReturnType<typeof createMediaRemovals>;
