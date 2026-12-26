import type { Db } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { loadStartingMeetup } from "@xom/services";
import { type Conn, isDead } from "./connection.ts";
import type { SpaceRuntimes } from "./space-registry.ts";

export const MEETUP_REMINDED_MAX_AGE_MS = 60_000;

interface MeetupReminderSyncDeps {
  db: Db;
  runtimes: Pick<SpaceRuntimes, "existing">;
  now: () => number;
  encode: (message: ServerMessage) => Uint8Array | null;
  sendBytes: (conn: Conn, bytes: Uint8Array) => void;
}

export function createMeetupReminderSync({ db, runtimes, now, encode, sendBytes }: MeetupReminderSyncDeps) {
  const delivered = new Map<string, number>();

  return async (busEvent: Extract<BusEvent, { type: "meetup.reminded" }>): Promise<void> => {
    const at = now();
    for (const [busEventId, deliveredAt] of delivered)
      if (at - deliveredAt > MEETUP_REMINDED_MAX_AGE_MS) delivered.delete(busEventId);
    const { busEventId, spaceId, data, t } = busEvent;
    if (!spaceId || at - t > MEETUP_REMINDED_MAX_AGE_MS || delivered.has(busEventId)) return;

    const runtime = await runtimes.existing(spaceId);
    const recipients = new Set(data.userIds);
    const isRecipient = (conn: Conn) =>
      conn.state === "joined" && !isDead(conn) && recipients.has(conn.userId);
    if (runtime && [...runtime.conns.values()].some(isRecipient)) {
      const clock = { now: () => new Date(now()) };
      const meetup = await loadStartingMeetup({ db, clock }, spaceId, data.meetupId, data.startsAt);
      if (meetup) {
        const bytes = encode({ type: "meetup:starting", meetup, t: at });
        if (!bytes) throw new Error("Failed to encode meetup:starting");
        for (const conn of runtime.conns.values()) if (isRecipient(conn)) sendBytes(conn, bytes);
      }
    }
    delivered.set(busEventId, at);
  };
}
