import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { loadMeetupForWorld } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export const MEETUP_EVENT_TYPES = [
  "meetup.started",
  "meetup.ended",
  "meetup.updated",
  "meetup.cancelled",
] as const;

export interface MeetupSyncDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
}

export function createMeetupSync({ db, log, now, runtimes }: MeetupSyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (
      event.type !== "meetup.started" &&
      event.type !== "meetup.ended" &&
      event.type !== "meetup.updated" &&
      event.type !== "meetup.cancelled"
    )
      return;
    if (!event.spaceId) {
      log.warn(`ignored ${event.type} ${event.busEventId}: missing spaceId`);
      return;
    }
    const rt = await runtimes.existing(event.spaceId);
    if (!rt) return;
    const { meetupId } = event.data;
    const t = now();
    if (event.type === "meetup.ended") {
      runtimes.emit(rt, rt.sim.endMeetup(meetupId, t), t);
      return;
    }
    const known = rt.sim.liveMeetupIds().includes(meetupId);
    if (event.type !== "meetup.started" && !known) return;
    const loaded = await loadMeetupForWorld({ db }, meetupId, new Date(t), event.type === "meetup.started");
    if (!loaded || loaded.spaceId !== rt.spaceId) return;
    const res = loaded.live ? rt.sim.startMeetup(loaded.live, t) : rt.sim.endMeetup(meetupId, t);
    runtimes.emit(rt, res, t);
  };
}
