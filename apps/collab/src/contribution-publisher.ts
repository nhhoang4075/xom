import { HOUR_MS } from "@xom/core/rules";
import { deleteExpiredCollabContributions, publishPendingCollabContributions } from "@xom/services";

const PUBLISH_INTERVAL_MS = 1000;

export function startCollabContributionPublisher(
  deps: Parameters<typeof publishPendingCollabContributions>[0],
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void>;
  let cleanup: Promise<void> | undefined;
  let stopping = false;

  function publish() {
    running = publishPendingCollabContributions(deps)
      .catch((error) => console.error("[collab] Could not publish saved contributions", error))
      .finally(() => {
        if (!stopping) timer = setTimeout(publish, PUBLISH_INTERVAL_MS);
      });
  }

  publish();
  const clean = () => {
    if (cleanup || stopping) return;
    cleanup = deleteExpiredCollabContributions(deps)
      .then(() => undefined)
      .catch((error) => console.error("[collab] Could not delete expired contribution records", error))
      .finally(() => {
        cleanup = undefined;
      });
  };
  const cleanupTimer = setInterval(clean, HOUR_MS);
  clean();
  return {
    async stop() {
      stopping = true;
      clearTimeout(timer);
      clearInterval(cleanupTimer);
      await Promise.all([running, cleanup]);
    },
  };
}
