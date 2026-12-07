import type { Clock } from "@xom/core/ports/clock";
import type { MediaProvider } from "@xom/core/ports/media";
import { mediaRevokeCutoffMs } from "@xom/core/rules";
import { type MediaRemovalInput, removeFromMediaRoom } from "@xom/services";
import type { Logger } from "./logger.ts";

export interface MediaRemovalsDeps {
  media: MediaProvider;
  log: Logger;
  clock: Clock;
  sleep: (ms: number) => Promise<unknown>;
}

interface Removal {
  done: Promise<void>;
  cutoffMs: number;
}

const REMOVAL_ATTEMPTS = 2;
const CUTOFF_WAITS = 3;

const keyOf = (userId: string, mediaRoom: string) => `${userId} ${mediaRoom}`;

export function createMediaRemovals({ media, log, clock, sleep }: MediaRemovalsDeps) {
  const latest = new Map<string, Removal>();

  const attempt = async (input: MediaRemovalInput) => {
    for (let i = 1; i <= REMOVAL_ATTEMPTS; i++) {
      try {
        await removeFromMediaRoom({ media }, input);
        return;
      } catch (err) {
        log.error(`media removal failed (attempt ${i} of ${REMOVAL_ATTEMPTS}): ${input.mediaRoom}`, err);
      }
    }
  };

  const remove = (input: MediaRemovalInput): void => {
    const key = keyOf(input.userId, input.mediaRoom);
    const previous = latest.get(key)?.done ?? Promise.resolve();
    latest.set(key, {
      done: previous.then(() => attempt(input)),
      cutoffMs: mediaRevokeCutoffMs(input.lostAccessAtMs),
    });
  };

  const latestFor = (userId: string, mediaRoom: string) => latest.get(keyOf(userId, mediaRoom));

  const waitUntil = async (atMs: number) => {
    for (let i = 0; i < CUTOFF_WAITS; i++) {
      const left = atMs - clock.now().getTime();
      if (left <= 0) return;
      await sleep(left);
    }
  };

  const settle = async (userId: string, mediaRoom: string) => {
    const removal = latestFor(userId, mediaRoom);
    if (removal) {
      await removal.done;
      await waitUntil(removal.cutoffMs);
    }
    return removal;
  };

  const idle = async () => {
    await Promise.all([...latest.values()].map((removal) => removal.done));
  };

  return { remove, latestFor, settle, idle };
}

export type MediaRemovals = ReturnType<typeof createMediaRemovals>;
