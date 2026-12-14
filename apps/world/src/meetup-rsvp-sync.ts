import { BUS_RETENTION_MS } from "@xom/core/ports/event-bus";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { type Conn, isDead } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

interface MeetupRsvpSyncDeps {
  runtimes: Pick<SpaceRuntimes, "existing">;
  now: () => number;
  encode: (message: ServerMessage) => Uint8Array | null;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
}

export function createMeetupRsvpSync({ runtimes, now, encode, sendBytes }: MeetupRsvpSyncDeps) {
  const delivered = new Map<string, number>();

  return async (busEvent: Extract<BusEvent, { type: "meetup.rsvp_changed" }>): Promise<void> => {
    const at = now();
    for (const [busEventId, deliveredAt] of delivered) {
      if (at - deliveredAt <= BUS_RETENTION_MS) break;
      delivered.delete(busEventId);
    }
    if (delivered.has(busEvent.busEventId)) return;

    const runtime = busEvent.spaceId ? await runtimes.existing(busEvent.spaceId) : undefined;
    if (runtime) {
      const bytes = encode({
        type: "meetup:rsvp_changed",
        meetupId: busEvent.data.meetupId,
        counts: busEvent.data.counts,
      });
      if (!bytes) throw new Error("Failed to encode meetup:rsvp_changed");
      for (const conn of runtime.conns.values()) {
        if (conn.state === "joined" && !isDead(conn)) sendBytes(conn, bytes);
      }
    }

    delivered.set(busEvent.busEventId, at);
  };
}
