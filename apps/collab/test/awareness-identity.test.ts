import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { boardAuthentication } from "#src/authentication.ts";
import { startCollab } from "#src/server.ts";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const SPACE = Bun.randomUUIDv7();
const people = {
  member: { userId: Bun.randomUUIDv7(), name: "An", access: "edit" as const },
  guest: { userId: Bun.randomUUIDv7(), name: "Khách", access: "view" as const },
  other: { userId: Bun.randomUUIDv7(), name: "Bình", access: "edit" as const },
};
const identityOf = ({ userId, name }: { userId: string; name: string }) => ({ userId, name });

function start() {
  const hooks = boardAuthentication(async ({ token }) => ({
    ...people[token as keyof typeof people],
    spaceId: SPACE,
    guestExpiresAt: null,
  }));
  const collab = startCollab({ port: 0, hooks });
  cleanups.push(() => collab.shutdown());
  return collab.port;
}

function connect(port: number, token: keyof typeof people) {
  return new Promise<HocuspocusProvider>((resolve) => {
    const provider: HocuspocusProvider = new HocuspocusProvider({
      url: `ws://localhost:${port}`,
      name: `space/${SPACE}/board/b`,
      document: new Y.Doc(),
      token,
      onSynced: () => resolve(provider),
    });
    cleanups.push(() => provider.destroy());
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const awarenessOf = (provider: HocuspocusProvider) => {
  if (!provider.awareness) throw new Error("no awareness");
  return provider.awareness;
};
const seenBy = (observer: HocuspocusProvider, subject: HocuspocusProvider) =>
  awarenessOf(observer).getStates().get(awarenessOf(subject).clientID);

function forge(attacker: HocuspocusProvider, clientId: number, state: Record<string, unknown> | null) {
  const awareness = awarenessOf(attacker);
  const clock = (awareness.meta.get(clientId)?.clock ?? 0) + 10;
  if (state) awareness.states.set(clientId, state);
  else awareness.states.delete(clientId);
  awareness.meta.set(clientId, { clock, lastUpdated: Date.now() });
  const change = { added: [], updated: state ? [clientId] : [], removed: state ? [] : [clientId] };
  awareness.emit("update", [change, "forged"]);
}

describe("awareness identity", () => {
  test("a forged userId and name, from a member or a guest, reach others as the real identity", async () => {
    const port = start();
    const observer = await connect(port, "other");
    for (const token of ["member", "guest"] as const) {
      const client = await connect(port, token);
      const pointer = { x: 3, y: 4, tool: "pointer" };
      awarenessOf(client).setLocalStateField("user", {
        userId: people.other.userId,
        name: "Giả",
        color: "#f00",
      });
      awarenessOf(client).setLocalStateField("pointer", pointer);
      await settle();
      expect(seenBy(observer, client)).toEqual({
        user: { ...identityOf(people[token]), color: "#f00" },
        pointer,
      });
    }
  });

  test("a connection cannot overwrite or remove another's state, even one that was cleared and set again", async () => {
    const port = start();
    const victim = await connect(port, "member");
    const observer = await connect(port, "other");
    const attacker = await connect(port, "guest");
    const user = identityOf(people.member);
    const state = { user, pointer: { x: 1, y: 1, tool: "pointer" } };
    const victimId = awarenessOf(victim).clientID;
    for (const round of [1, 2]) {
      awarenessOf(victim).setLocalState(null);
      awarenessOf(victim).setLocalState(state);
      await settle();
      forge(attacker, victimId, { user, pointer: { x: 9, y: 9, tool: "laser" } });
      await settle();
      expect({ round, state: seenBy(observer, victim) }).toEqual({ round, state });
      forge(attacker, victimId, null);
      await settle();
      expect({ round, state: seenBy(observer, victim) }).toEqual({ round, state });
    }
  });
});
