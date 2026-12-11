import { BUS_RETENTION_MS } from "@xom/core/ports/event-bus";
import type { Db } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { readWalletBalance } from "@xom/services";
import { type Conn, isDead } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

interface WalletSyncDeps {
  db: Db;
  runtimes: SpaceRuntimes;
  userConns: ReadonlyMap<string, ReadonlySet<Conn>>;
  now: () => number;
  encode: (message: ServerMessage) => Uint8Array | null;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
}

export function createWalletSync({ db, runtimes, userConns, now, encode, sendBytes }: WalletSyncDeps) {
  const delivered = new Map<string, number>();

  const handle = async (busEvent: Extract<BusEvent, { type: "wallet.changed" }>) => {
    if (delivered.has(busEvent.busEventId)) return;
    const { owner, ownerId } = busEvent.data;
    const recipients = owner === "user" ? userConns.get(ownerId) : runtimes.ready.get(ownerId)?.conns;
    if (recipients?.size) {
      const balance = (await readWalletBalance({ db }, busEvent.data)) ?? busEvent.data.balance;
      const bytes = encode({ type: "wallet:changed", ...busEvent.data, balance, t: busEvent.t });
      if (!bytes) return;
      for (const conn of recipients.values()) {
        if (conn.state === "joined" && !isDead(conn)) sendBytes(conn, bytes);
      }
    }
    delivered.set(busEvent.busEventId, now());
  };

  const sweep = (at: number) => {
    for (const [busEventId, deliveredAt] of delivered) {
      if (at - deliveredAt <= BUS_RETENTION_MS) break;
      delivered.delete(busEventId);
    }
  };

  return { handle, sweep };
}
