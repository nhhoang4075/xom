import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { type Conn, isDead } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

interface ChatRemovalSyncDeps {
  runtimes: SpaceRuntimes;
  userConns: ReadonlyMap<string, ReadonlySet<Conn>>;
  now: () => number;
  encode: (message: ServerMessage) => Uint8Array | null;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
}

export function createChatRemovalSync({ runtimes, userConns, now, encode, sendBytes }: ChatRemovalSyncDeps) {
  return async (busEvent: Extract<BusEvent, { type: "chat.removed" }>): Promise<void> => {
    const { chatMessageId, channel, zoneId, dmUserIds } = busEvent.data;
    const t = now();
    if (channel === "dm") {
      const bytes = encode({ type: "chat:removed", chatMessageId, channel, t });
      if (!bytes || !dmUserIds) return;
      for (const userId of new Set(dmUserIds)) {
        for (const conn of userConns.get(userId) ?? []) {
          if (conn.state === "joined" && !isDead(conn)) sendBytes(conn, bytes);
        }
      }
      return;
    }
    if (!busEvent.spaceId) return;
    const rt = await runtimes.existing(busEvent.spaceId);
    if (!rt) return;
    runtimes.emit(rt, rt.sim.removeChat({ chatMessageId, channel, zoneId }, t), t);
  };
}
