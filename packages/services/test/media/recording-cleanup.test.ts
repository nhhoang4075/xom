import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { purgeExpiredRecordings } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, objectStore } = useServices("recording_cleanup");
const { recordings } = schema;
const uid = () => Bun.randomUUIDv7();
const day = 86400000;

async function fixture() {
  const spaceId = await makeSpace(deps.db, await makeUser(deps.db));
  const zoneId = uid();
  const spaceItemId = uid();
  await deps.db.insert(schema.zones).values({ id: zoneId, spaceId, zoneKey: "meeting-b", name: "Meeting" });
  await deps.db
    .insert(schema.items)
    .values({
      itemKey: "recorder",
      kind: "furniture",
      function: "recorder",
      name: "Recorder",
      footprintW: 1,
      footprintH: 1,
    })
    .onConflictDoNothing();
  await deps.db
    .insert(schema.spaceItems)
    .values({ id: spaceItemId, spaceId, zoneId, itemKey: "recorder", tx: 16, ty: 6 });
  return async (data: Partial<typeof recordings.$inferInsert>) => {
    const id = uid();
    const objectKey = `spaces/${spaceId}/recordings/${id}.mp4`;
    await deps.db.insert(recordings).values({ id, spaceId, zoneId, spaceItemId, objectKey, ...data });
    return { id, objectKey };
  };
}

async function exists(id: string) {
  const rows = await deps.db.select().from(recordings).where(eq(recordings.id, id));
  return rows.length === 1;
}

test("retention uses end time, creation only for never-started terminal rows, and early deletion", async () => {
  const insert = await fixture();
  const now = clock.now();
  const old = new Date(+now - 31 * day);
  const cutoff = new Date(+now - 30 * day);
  const ready = { status: "ready" as const, startedAt: old, endedAt: now, sizeBytes: 3, durationMs: 1000 };
  const remove = [
    await insert({ ...ready, endedAt: cutoff }),
    await insert({ ...ready, deletedAt: now }),
    await insert({ status: "failed", createdAt: old }),
    await insert({ status: "cancelled", createdAt: old }),
    await insert({ status: "failed", startedAt: old, endedAt: old }),
  ];
  const keep = [
    await insert({ ...ready, endedAt: new Date(+cutoff + 1), createdAt: old }),
    await insert({ status: "pending", createdAt: old }),
    await insert({ status: "failed", startedAt: old, createdAt: old }),
    await insert({ status: "cancelled", createdAt: cutoff }),
    await insert({ status: "processing", startedAt: old, createdAt: old }),
    await insert({ status: "failed", createdAt: old, endedAt: now }),
  ];
  const removed: string[] = [];
  const store = Object.create(objectStore) as typeof objectStore;
  store.delete = async (key) => {
    const match = remove.find((row) => row.objectKey === key);
    expect(match).toBeDefined();
    expect(await exists(match!.id)).toBe(true);
    removed.push(key);
  };
  expect(await purgeExpiredRecordings({ ...deps, objectStore: store })).toEqual({ purged: 5 });
  expect(removed.sort()).toEqual(remove.map((row) => row.objectKey).sort());
  for (const row of keep) expect(await exists(row.id)).toBe(true);
  for (const row of remove) expect(await exists(row.id)).toBe(false);
  expect(await purgeExpiredRecordings(deps)).toEqual({ purged: 0 });
});

test("object deletion failure preserves the row for retry, including when the object has gone", async () => {
  const insert = await fixture();
  const row = await insert({ status: "cancelled", createdAt: new Date(+clock.now() - 31 * day) });
  const store = Object.create(objectStore) as typeof objectStore;
  store.delete = async () => {
    throw new Error("Storage unavailable");
  };
  await expect(purgeExpiredRecordings({ ...deps, objectStore: store })).rejects.toThrow(
    "Storage unavailable",
  );
  expect(await exists(row.id)).toBe(true);
  expect(await purgeExpiredRecordings(deps)).toEqual({ purged: 1 });
  expect(await exists(row.id)).toBe(false);
});

test("cleanup cannot remove another space's object through a mismatched key", async () => {
  const insert = await fixture();
  const objectKey = `spaces/${uid()}/recordings/${uid()}.mp4`;
  const { id } = await insert({ status: "failed", createdAt: new Date(+clock.now() - 31 * day), objectKey });
  const store = Object.create(objectStore) as typeof objectStore;
  let attempts = 0;
  store.delete = async () => {
    attempts++;
  };
  await expect(purgeExpiredRecordings({ ...deps, objectStore: store })).rejects.toThrow(
    "Invalid recording object key",
  );
  expect(attempts).toBe(0);
  expect(await exists(id)).toBe(true);
});
