import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { getUserSettings } from "@xom/services";
import type { Conn } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export interface PrivacySyncDeps {
  db: Db;
  now: () => number;
  runtimes: SpaceRuntimes;
  userConns: ReadonlyMap<string, ReadonlySet<Conn>>;
}

export function createPrivacySync({ db, now, runtimes, userConns }: PrivacySyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "privacy.changed") return;
    const { userId } = event.data;
    await Promise.all([...(userConns.get(userId) ?? [])].map((conn) => conn.tail));
    const present = [...runtimes.ready.values()].filter((rt) => rt.sim.hasAvatar(userId));
    if (present.length === 0) return;
    const { privacy } = await getUserSettings({ db }, userId);
    const t = now();
    for (const rt of present) runtimes.emit(rt, rt.sim.setShowFocusing(userId, privacy.showFocusing), t);
  };
}
