import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { FakeClock, MemoryEventBus, randomIds } from "@xom/adapters";
import { createDb, runMigrations, schema } from "@xom/db";
import { removeMember } from "@xom/services";
import { SQL } from "bun";
import * as Y from "yjs";
import { collabAuthentication } from "#src/authentication.ts";
import { evictMembersOnChange } from "#src/member-eviction.ts";
import { startCollab } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_collab_test"}_removal`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const cleanups: (() => unknown)[] = [];
let db: ReturnType<typeof createDb>["db"];
let closeDb: () => Promise<void>;

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const connection = createDb(url);
  db = connection.db;
  closeDb = connection.close;
});

afterAll(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  await closeDb();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

let counter = 0;
async function makeUser(name: string) {
  const id = Bun.randomUUIDv7();
  counter++;
  await db
    .insert(schema.users)
    .values({ id, handle: `${name}_${counter}`, email: `${name}${counter}@ex.vn`, displayName: name });
  return id;
}

async function rig() {
  const bus = new MemoryEventBus();
  const deps = { db, eventBus: bus, ids: randomIds, clock: new FakeClock() };
  const owner = await makeUser("owner");
  const member = await makeUser("member");
  const other = await makeUser("other");
  const spaceId = Bun.randomUUIDv7();
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.spaces)
      .values({ id: spaceId, name: "Xóm thử", templateKey: "team_office", createdBy: owner });
    await tx.insert(schema.spaceMembers).values([
      { spaceId, userId: owner, role: "owner" },
      { spaceId, userId: member, role: "member" },
      { spaceId, userId: other, role: "member" },
    ]);
  });
  const collab = startCollab({
    port: 0,
    hooks: collabAuthentication(async ({ token }) => ({
      userId: token,
      name: token,
      spaceId,
      access: "edit" as const,
    })),
  });
  const handle = await evictMembersOnChange(
    bus,
    "test",
    collab.closeUser,
    collab.closeSpace,
    collab.closeMinutes,
  );
  cleanups.push(() => handle.stop());
  cleanups.push(() => collab.shutdown());
  const name = `space/${spaceId}/board/${Bun.randomUUIDv7()}`;
  const join = (userId: string) =>
    new Promise<{ closedAt: () => number | null }>((resolve) => {
      let closedAt: number | null = null;
      const provider: HocuspocusProvider = new HocuspocusProvider({
        url: `ws://localhost:${collab.port}`,
        name,
        document: new Y.Doc(),
        token: userId,
        onSynced: () => resolve({ closedAt: () => closedAt }),
        onClose: () => {
          closedAt ??= performance.now();
        },
      });
      cleanups.push(() => provider.destroy());
    });
  return { deps, owner, member, other, spaceId, join };
}

describe("a real removeMember closes the whiteboard connection (F-ADM-05, within 2 s)", () => {
  test("a kick closes that person's connection and nobody else's", async () => {
    const r = await rig();
    const kicked = await r.join(r.member);
    const stays = await r.join(r.other);
    const before = performance.now();
    await removeMember(r.deps, r.owner, r.spaceId, r.member);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const closedAt = kicked.closedAt();
    expect(closedAt).not.toBeNull();
    expect((closedAt ?? Number.POSITIVE_INFINITY) - before).toBeLessThan(2000);
    expect(stays.closedAt()).toBeNull();
  });

  test("leaving closes the leaver's own connection", async () => {
    const r = await rig();
    const leaver = await r.join(r.member);
    await removeMember(r.deps, r.member, r.spaceId, r.member);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(leaver.closedAt()).not.toBeNull();
  });
});
