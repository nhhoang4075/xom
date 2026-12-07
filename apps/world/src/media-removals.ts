import type { MediaProvider } from "@xom/core/ports/media";
import { type MediaRemovalInput, removeFromMediaRoom } from "@xom/services";
import type { Logger } from "./logger.ts";

export interface MediaRemovalsDeps {
  media: MediaProvider;
  log: Logger;
}

const REMOVAL_ATTEMPTS = 2;

const keyOf = (userId: string, mediaRoom: string) => `${userId} ${mediaRoom}`;

export function createMediaRemovals({ media, log }: MediaRemovalsDeps) {
  const latest = new Map<string, Promise<void>>();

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
    const previous = latest.get(key) ?? Promise.resolve();
    latest.set(
      key,
      previous.then(() => attempt(input)),
    );
  };

  const latestFor = (userId: string, mediaRoom: string) => latest.get(keyOf(userId, mediaRoom));

  const idle = async () => {
    await Promise.all(latest.values());
  };

  return { remove, latestFor, idle };
}

export type MediaRemovals = ReturnType<typeof createMediaRemovals>;
