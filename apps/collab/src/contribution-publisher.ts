import { publishPendingCollabContributions } from "@xom/services";

const PUBLISH_INTERVAL_MS = 1000;

export function startCollabContributionPublisher(
  deps: Parameters<typeof publishPendingCollabContributions>[0],
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void>;
  let stopping = false;

  function publish() {
    running = publishPendingCollabContributions(deps)
      .catch((error) => console.error("[collab] Could not publish saved contributions", error))
      .finally(() => {
        if (!stopping) timer = setTimeout(publish, PUBLISH_INTERVAL_MS);
      });
  }

  publish();
  return {
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await running;
    },
  };
}
