import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { MemoryEventBus } from "@xom/adapters";
import { meetupOccurrenceId, noteDocName } from "@xom/core/rules";
import * as Y from "yjs";
import { collabAuthentication } from "#src/authentication.ts";
import { evictMembersOnChange } from "#src/member-eviction.ts";
import { startCollab } from "#src/server.ts";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const SPACE = Bun.randomUUIDv7();
const [MEMBER, GUEST, OTHER] = [Bun.randomUUIDv7(), Bun.randomUUIDv7(), Bun.randomUUIDv7()];
const BOARD = Bun.randomUUIDv7();
const refused = (code: string) => Object.assign(new Error(code), { code });
const people: Record<string, { userId: string; access: "edit" | "view" }> = {
  member: { userId: MEMBER, access: "edit" },
  guest: { userId: GUEST, access: "view" },
  other: { userId: OTHER, access: "edit" },
};
const authenticate = async ({ token }: { token: string; documentName: string }) => {
  const person = people[token];
  if (person) return { ...person, name: token, spaceId: SPACE };
  throw refused(token);
};

function start() {
  const collab = startCollab({ port: 0, hooks: collabAuthentication(authenticate as never) });
  cleanups.push(() => collab.shutdown());
  return collab;
}

function connect(port: number, token: string, name = `space/${SPACE}/board/${BOARD}`) {
  const document = new Y.Doc();
  return new Promise<{
    provider: HocuspocusProvider;
    document: Y.Doc;
    failure?: string;
    closed: () => boolean;
  }>((resolve) => {
    let closed = false;
    const provider: HocuspocusProvider = new HocuspocusProvider({
      url: `ws://localhost:${port}`,
      name,
      document,
      token,
      onSynced: () => resolve({ provider, document, closed: () => closed }),
      onAuthenticationFailed: ({ reason }) =>
        resolve({ provider, document, failure: reason, closed: () => closed }),
      onClose: () => {
        closed = true;
      },
    });
    cleanups.push(() => provider.destroy());
  });
}

describe("board permissions at connect time", () => {
  test("each refusal reaches the client with its own reason", async () => {
    const { port } = start();
    for (const [token, reason] of [
      ["token_expired", "token_expired"],
      ["unauthenticated", "unauthenticated"],
      ["forbidden", "forbidden"],
      ["not_found", "doc_not_found"],
    ] as const)
      expect((await connect(port, token)).failure).toBe(reason);
  });

  test("a member's strokes reach others, a guest's are dropped and its scope is readonly", async () => {
    const { port } = start();
    const member = await connect(port, "member");
    const guest = await connect(port, "guest");
    expect(member.provider.authorizedScope).toBe("read-write");
    expect(guest.provider.authorizedScope).toBe("readonly");
    guest.document.getMap("elements").set("guest-stroke", 1);
    member.document.getMap("elements").set("member-stroke", 1);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const observer = await connect(port, "other");
    expect(observer.document.getMap("elements").toJSON()).toEqual({ "member-stroke": 1 });
  });
});

describe("closing connections when membership changes", () => {
  const event = (type: "member.left" | "member.updated" | "space.deleted", data: object, spaceId = SPACE) =>
    ({ busEventId: Bun.randomUUIDv7(), type, v: 1, t: Date.now(), spaceId, data }) as never;

  async function run(
    type: "member.left" | "member.updated" | "space.deleted",
    data: object,
    spaceId = SPACE,
  ) {
    const collab = start();
    const bus = new MemoryEventBus();
    const handle = await evictMembersOnChange(
      bus,
      "test",
      collab.closeUser,
      collab.closeSpace,
      collab.closeMinutes,
    );
    cleanups.push(() => handle.stop());
    const member = await connect(collab.port, "member");
    const other = await connect(collab.port, "other");
    await bus.publish(event(type, data, spaceId));
    await new Promise((resolve) => setTimeout(resolve, 300));
    return { member, other };
  }

  test("member.left closes that person's connection and nobody else's", async () => {
    const { member, other } = await run("member.left", { userId: MEMBER, reason: "removed" });
    expect(member.closed()).toBe(true);
    expect(other.closed()).toBe(false);
  });

  test("member.updated closes it too, so the next connection gets the new scope", async () => {
    const { member } = await run("member.updated", { userId: MEMBER, role: "guest" });
    expect(member.closed()).toBe(true);
  });

  test("space.deleted closes every connection of that space", async () => {
    const { member, other } = await run("space.deleted", {});
    expect(member.closed()).toBe(true);
    expect(other.closed()).toBe(true);
  });

  test("meetup.updated closes the minutes of that event only, so access is checked again", async () => {
    const collab = start();
    const bus = new MemoryEventBus();
    const handle = await evictMembersOnChange(
      bus,
      "test",
      collab.closeUser,
      collab.closeSpace,
      collab.closeMinutes,
    );
    cleanups.push(() => handle.stop());
    const meetupId = Bun.randomUUIDv7();
    const minutesOf = (id: string) => noteDocName(SPACE, meetupOccurrenceId(id, "2026-12-28"));
    const minutes = await connect(collab.port, "member", minutesOf(meetupId));
    const others = await connect(collab.port, "member", minutesOf(Bun.randomUUIDv7()));
    const board = await connect(collab.port, "member");
    const data = { meetupId, zoneId: null, startsAt: 1, endsAt: 2 };
    await bus.publish({
      busEventId: Bun.randomUUIDv7(),
      type: "meetup.updated",
      v: 1,
      t: Date.now(),
      spaceId: SPACE,
      data,
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect([minutes.closed(), others.closed(), board.closed()]).toEqual([true, false, false]);
  });

  test("an event of another space leaves the connection open", async () => {
    const { member } = await run("member.left", { userId: MEMBER, reason: "left" }, Bun.randomUUIDv7());
    expect(member.closed()).toBe(false);
  });
});
