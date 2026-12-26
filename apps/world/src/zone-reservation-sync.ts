import type { ZoneReservation } from "@xom/core/sim";
import type { BusEvent } from "@xom/protocol/bus";
import type { Logger } from "./logger.ts";
import { createSerialQueue } from "./serial-queue.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export interface ZoneReservationSyncDeps {
  log: Logger;
  now: () => number;
  runtimes: Pick<SpaceRuntimes, "existing" | "emit">;
  load: (spaceId: string, now: Date) => Promise<ZoneReservation[]>;
}

export type MeetupChangedEvent = Extract<
  BusEvent,
  { type: "meetup.created" | "meetup.updated" | "meetup.cancelled" | "meetup.rsvp_changed" }
>;

export function createZoneReservationSync({ log, now, runtimes, load }: ZoneReservationSyncDeps) {
  const queue = createSerialQueue();

  return async (event: MeetupChangedEvent): Promise<void> => {
    const { spaceId } = event;
    if (!spaceId) {
      log.warn(`ignored ${event.type} ${event.busEventId}: missing spaceId`);
      return;
    }
    await queue.run(spaceId, async () => {
      const rt = await runtimes.existing(spaceId);
      if (!rt) return;
      const reservations = await load(spaceId, new Date(now()));
      const t = now();
      runtimes.emit(rt, rt.sim.setReservations(reservations, t), t);
    });
  };
}
