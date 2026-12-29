import type { EventBus } from "@xom/core/ports/event-bus";
import type { Db } from "@xom/db";
import { listPendingThanksEvents, markThanksEventsPublished } from "@xom/services";
import type { Logger } from "./logger.ts";

const THANKS_BATCH_SIZE = 200;

export function createThanksPublisher({ db, bus, log }: { db: Db; bus: EventBus; log: Logger }) {
  let publishing: Promise<void> | undefined;

  const publish = async () => {
    try {
      const busEvents = await listPendingThanksEvents({ db }, THANKS_BATCH_SIZE);
      const publishedThanksIds: string[] = [];
      try {
        for (const busEvent of busEvents) {
          await bus.publish(busEvent, { deduplicate: true });
          publishedThanksIds.push(busEvent.data.thanksId);
        }
      } finally {
        await markThanksEventsPublished({ db }, publishedThanksIds);
      }
    } catch (error) {
      log.error("thanks.sent publish failed, will retry", error);
    }
  };

  const flush = () => {
    publishing ??= publish().finally(() => {
      publishing = undefined;
    });
    return publishing;
  };

  return { flush };
}
