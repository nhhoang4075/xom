import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { loadZoneAccess } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export interface ZoneAccessSyncDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
}

export function createZoneAccessSync({ db, log, now, runtimes }: ZoneAccessSyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "zone.configured" || !event.data.accessChanged) return;
    if (!event.spaceId) {
      log.warn(`ignored zone.configured ${event.busEventId}: missing spaceId`);
      return;
    }
    const rt = runtimes.ready.get(event.spaceId);
    if (!rt) return;
    const userIds = [...rt.conns.keys()];
    if (userIds.length === 0) return;
    const access = await loadZoneAccess({ db }, rt.spaceId, userIds);
    for (const userId of userIds) {
      if (!rt.conns.has(userId)) continue;
      const t = now();
      runtimes.emit(rt, rt.sim.setZoneAccess(userId, access.get(userId) ?? [], t), t);
    }
  };
}
