import { describe, expect, test } from "bun:test";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import type { Conn } from "#src/connection.ts";
import { createMeetupSync } from "#src/meetup-sync.ts";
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
    const handle = createMeetupSync({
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

test("calendar change signals contain no identifiers or private meetup details", async () => {
  const joined = { state: "joined", closing: false } as Conn;
  const runtime = { conns: new Map([["joined", joined]]) };
  const runtimes = {
    existing: async (id: string) => (id === spaceId ? runtime : undefined),
  } as unknown as Pick<SpaceRuntimes, "existing">;
  const messages: ServerMessage[] = [];
  const recipients: Conn[] = [];
  const handle = createMeetupSync({
    runtimes,
    now: () => 100,
    encode: (message) => {
      messages.push(message);
      return new Uint8Array([1]);
    },
    sendBytes: (conn) => recipients.push(conn),
  });
  const base = { v: 1 as const, t: 100, spaceId };
  const created = {
    ...base,
    busEventId: "0198a000-0000-7000-8000-0000000000e6",
    type: "meetup.created" as const,
    data: { meetupId, hostId: meetupId, zoneId: null, startsAt: 200, endsAt: 300 },
  };
  await handle(created);
  await handle(created);
  await handle({
    ...base,
    busEventId: "0198a000-0000-7000-8000-0000000000e7",
    type: "meetup.updated",
    data: { meetupId, zoneId: null, startsAt: 400, endsAt: 500 },
  });
  await handle({
    ...base,
    busEventId: "0198a000-0000-7000-8000-0000000000e8",
    type: "meetup.cancelled",
    data: { meetupId },
  });
  expect(messages).toEqual(Array.from({ length: 3 }, () => ({ type: "meetup:changed" })));
  expect(recipients).toEqual([joined, joined, joined]);
});
