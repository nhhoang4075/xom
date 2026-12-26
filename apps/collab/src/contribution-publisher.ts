import {
  deleteExpiredCollabContributions,
  nextCollabContributionExpiry,
  publishPendingCollabContributions,
} from "@xom/services";

const PUBLISH_RETRY_DELAY_MS = 1000;
const MIN_CLEANUP_DELAY_MS = 1000;
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export interface CollabContributionPublisherTasks {
  publishPending: () => Promise<void>;
  deleteExpired: () => Promise<number>;
  nextExpiry: () => Promise<Date | null>;
  now?: () => number;
}

export function startCollabContributionPublisher(
  deps: Parameters<typeof publishPendingCollabContributions>[0],
  tasks: CollabContributionPublisherTasks = {
    publishPending: () => publishPendingCollabContributions(deps),
    deleteExpired: () => deleteExpiredCollabContributions(deps),
    nextExpiry: () => nextCollabContributionExpiry(deps),
  },
) {
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let cleanup: Promise<void> | undefined;
  let publishRequested = false;
  let stopping = false;

  async function scheduleCleanup() {
    if (stopping) return;
    if (cleanupTimer) clearTimeout(cleanupTimer);
    cleanupTimer = undefined;
    const nextExpiry = await tasks.nextExpiry();
    if (stopping || !nextExpiry) return;
    const now = tasks.now?.() ?? Date.now();
    const delay = Math.min(MAX_TIMER_DELAY_MS, Math.max(MIN_CLEANUP_DELAY_MS, nextExpiry.getTime() - now));
    cleanupTimer = setTimeout(clean, delay);
  }

  function clean() {
    if (stopping || cleanup) return;
    cleanupTimer = undefined;
    cleanup = tasks
      .deleteExpired()
      .then(scheduleCleanup)
      .catch((error) => {
        console.error("[collab] Could not delete expired contribution records", error);
        if (!stopping) cleanupTimer = setTimeout(clean, PUBLISH_RETRY_DELAY_MS);
      })
      .finally(() => {
        cleanup = undefined;
      });
  }

  function publish() {
    if (stopping) return;
    publishRequested = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = undefined;
    running = tasks
      .publishPending()
      .then(scheduleCleanup)
      .catch((error) => {
        console.error("[collab] Could not publish saved contributions", error);
        if (!stopping) retryTimer = setTimeout(publish, PUBLISH_RETRY_DELAY_MS);
      })
      .finally(() => {
        running = undefined;
        if (publishRequested && !stopping) publish();
      });
  }

  function notify() {
    if (stopping) return;
    publishRequested = true;
    if (!running) publish();
  }

  clean();
  notify();

  return {
    notify,
    async stop() {
      stopping = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (cleanupTimer) clearTimeout(cleanupTimer);
      await Promise.all([running, cleanup]);
    },
  };
}
