import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { loadUserLook } from "@xom/services";
import type { Conn } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export interface LookSyncDeps {
  db: Db;
  now: () => number;
  runtimes: SpaceRuntimes;
  userConns: ReadonlyMap<string, ReadonlySet<Conn>>;
}

export function createLookSync({ db, now, runtimes, userConns }: LookSyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "look.changed") return;
    const { userId } = event.data;
    await Promise.all([...(userConns.get(userId) ?? [])].map((conn) => conn.tail));
    const present = [...runtimes.ready.values()].filter((rt) => rt.sim.hasAvatar(userId));
    if (present.length === 0) return;
    const look = await loadUserLook({ db }, userId);
    if (!look) return;
    const t = now();
    for (const rt of present) runtimes.emit(rt, rt.sim.setLook(userId, look, t), t);
  };
}
