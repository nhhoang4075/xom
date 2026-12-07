import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { loadZoneSettings } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export interface ZoneSettingsSyncDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: SpaceRuntimes;
}

export function createZoneSettingsSync({ db, log, now, runtimes }: ZoneSettingsSyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "zone.configured") return;
    if (!event.spaceId) {
      log.warn(`ignored zone.configured ${event.busEventId}: missing spaceId`);
      return;
    }
    const rt = await runtimes.existing(event.spaceId);
    if (!rt) return;
    const settings = await loadZoneSettings({ db }, rt.spaceId, event.data.zoneId);
    if (!settings) return;
    const t = now();
    runtimes.emit(rt, rt.sim.configureZone(event.data.zoneId, settings, t), t);
  };
}
