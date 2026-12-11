import type { EventBus } from "@xom/core/ports/event-bus";
import type { Db } from "@xom/db";
import { listPendingZoneLeftEvents, markZoneLeftEventsPublished } from "@xom/services";
import type { Logger } from "./logger.ts";

const ZONE_LEFT_BATCH_SIZE = 200;

export function createZoneLeftPublisher({ db, bus, log }: { db: Db; bus: EventBus; log: Logger }) {
  let publishing: Promise<void> | undefined;

  const publish = async () => {
    try {
      const busEvents = await listPendingZoneLeftEvents({ db }, ZONE_LEFT_BATCH_SIZE);
      const publishedZoneVisitIds: string[] = [];
      try {
        for (const busEvent of busEvents) {
          await bus.publish(busEvent, { deduplicate: true });
          publishedZoneVisitIds.push(busEvent.data.zoneVisitId);
        }
      } finally {
        await markZoneLeftEventsPublished({ db }, publishedZoneVisitIds);
      }
    } catch (error) {
      log.error("zone.left publish failed, will retry", error);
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
