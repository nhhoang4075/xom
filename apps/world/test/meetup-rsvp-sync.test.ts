import { describe, expect, test } from "bun:test";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import type { Conn } from "#src/connection.ts";
import { createMeetupRsvpSync } from "#src/meetup-rsvp-sync.ts";
import type { SpaceRuntimes } from "#src/space-registry.ts";

const spaceId = "0198a000-0000-7000-8000-0000000000c3";
const meetupId = "0198a000-0000-7000-8000-0000000000d4";

describe("meetup RSVP sync", () => {
  test("broadcasts new counts once to joined connections in the space", async () => {
    const joined = { state: "joined", closing: false } as Conn;
    const closed = { state: "closed", closing: false } as Conn;
    const runtime = {
      conns: new Map([
        ["joined", joined],
        ["closed", closed],
      ]),
    };
    const runtimes = {
      existing: async (id: string) => (id === spaceId ? runtime : undefined),
    } as unknown as Pick<SpaceRuntimes, "existing">;
    const sent: Array<{ conn: Conn; bytes: Uint8Array }> = [];
    const messages: ServerMessage[] = [];
    const bytes = new Uint8Array([1]);
    const handle = createMeetupRsvpSync({
      runtimes,
      now: () => 100,
      encode: (message) => {
        messages.push(message);
        return bytes;
      },
      sendBytes: (conn, messageBytes) => sent.push({ conn, bytes: messageBytes }),
    });
    const event: Extract<BusEvent, { type: "meetup.rsvp_changed" }> = {
      busEventId: "0198a000-0000-7000-8000-0000000000e5",
      type: "meetup.rsvp_changed",
      v: 1,
      t: 100,
      spaceId,
      data: { meetupId, counts: { yes: 1, maybe: 2, no: 0 } },
    };

    await handle(event);
    await handle(event);

    expect(messages).toEqual([
      { type: "meetup:rsvp_changed", meetupId, counts: { yes: 1, maybe: 2, no: 0 } },
    ]);
    expect(sent).toEqual([{ conn: joined, bytes }]);
  });
});
