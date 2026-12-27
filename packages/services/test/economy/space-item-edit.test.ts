import { expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import { createSpacePurchase } from "#src/economy/space-purchase.ts";
import { adjustWallet, createSpace, moveSpaceItem, storeSpaceItem } from "#src/index.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("space_item_edit");
const { spaceItems, spaceMembers } = schema;

async function office(handle: string) {
  const owner = await makeUser(deps.db, handle);
  const { spaceId } = await createSpace(deps, owner, {
    name: "Edit Office",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  await adjustWallet(deps, {
    owner: { spaceId },
    currency: "coin",
    delta: 500,
    idempotencyKey: `test-fund:${spaceId}`,
  });
  return { owner, spaceId };
}

const builtin = async (spaceId: string, itemKey: string) => {
  const [row] = await deps.db
    .select()
    .from(spaceItems)
    .where(and(eq(spaceItems.spaceId, spaceId), eq(spaceItems.itemKey, itemKey)))
    .limit(1);
  if (!row) throw new Error(`missing ${itemKey}`);
  return row;
};

async function editDeps() {
  const eventBus = new MemoryEventBus();
  const events: BusEvent[] = [];
  await eventBus.subscribe({ group: "edit", consumer: "test" }, async (event) => {
    events.push(event);
  });
  return { events, deps: { db: deps.db, clock: deps.clock, ids: deps.ids, eventBus } };
}

test("a bought item is moved, stored and placed again, and each change is published", async () => {
  const { owner, spaceId } = await office("edit_bought");
  const { deps: edit, events } = await editDeps();
  const bought = await createSpacePurchase(deps, owner, spaceId, "test-edit-plant", {
    itemKey: "potted_plant",
    placement: { tx: 28, ty: 15, dir: "down" },
  });
  const id = bought.spaceItem?.spaceItemId ?? "";

  const moved = await moveSpaceItem(edit, owner, id, { tx: 30, ty: 15, dir: "down" });
  expect(moved).toMatchObject({ tx: 30, ty: 15, stored: false });
  await storeSpaceItem(edit, owner, id);
  expect((await builtin(spaceId, "potted_plant")).storedAt).not.toBeNull();
  const back = await moveSpaceItem(edit, owner, id, { tx: 28, ty: 15, dir: "down" });
  expect(back).toMatchObject({ tx: 28, ty: 15, stored: false });
  expect(events.map(({ type }) => type)).toEqual(["item.moved", "item.removed", "item.moved"]);
});

test("the built-in camera can be moved inside a meeting room but not stored", async () => {
  const { owner, spaceId } = await office("edit_camera");
  const { deps: edit } = await editDeps();
  const camera = await builtin(spaceId, "recorder");

  await expect(moveSpaceItem(edit, owner, camera.id, { tx: 28, ty: 15, dir: "down" })).rejects.toMatchObject({
    code: "validation_failed",
    details: { reason: "zone" },
  });
  await expect(storeSpaceItem(edit, owner, camera.id)).rejects.toMatchObject({ code: "conflict" });
  expect(await moveSpaceItem(edit, owner, camera.id, { tx: 9, ty: 6, dir: "down" })).toMatchObject({
    tx: 9,
    ty: 6,
    builtin: true,
  });
});

test.each(["radio", "cabinet", "calendar", "whiteboard"])("the built-in %s cannot be edited", async (key) => {
  const { owner, spaceId } = await office(`edit_fixed_${key}`);
  const { deps: edit } = await editDeps();
  const item = await builtin(spaceId, key);
  await expect(moveSpaceItem(edit, owner, item.id, { tx: 28, ty: 15, dir: "down" })).rejects.toMatchObject({
    code: "forbidden",
  });
});

test("members and outsiders cannot edit items", async () => {
  const { spaceId } = await office("edit_roles");
  const { deps: edit } = await editDeps();
  const member = await makeUser(deps.db, "edit_member");
  const outsider = await makeUser(deps.db, "edit_outsider");
  await deps.db.insert(spaceMembers).values({ spaceId, userId: member, role: "member" });
  const camera = await builtin(spaceId, "recorder");
  const at = { tx: 9, ty: 6, dir: "down" as const };
  await expect(moveSpaceItem(edit, member, camera.id, at)).rejects.toMatchObject({ code: "forbidden" });
  await expect(moveSpaceItem(edit, outsider, camera.id, at)).rejects.toMatchObject({ code: "not_found" });
});
