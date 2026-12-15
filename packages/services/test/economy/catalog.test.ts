import { beforeAll, describe, expect, test } from "bun:test";
import {
  acceptInvite,
  adjustWallet,
  createInvite,
  createSpace,
  getItem,
  listItems,
  listSpaceItems,
  listSpacePurchases,
  purchaseSpaceItem,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { seedTestItems } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("economy_catalog");

beforeAll(async () => {
  await seedTestItems(deps.db);
});

describe("item catalog and space inventory/purchases (F-ECO-04)", () => {
  test("listItems filters active priced items by kind and getItem returns one or 404", async () => {
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: "test_hat_item",
        kind: "wearable",
        layer: "hair",
        name: "Mũ thử",
        price: 50,
        data: { description: "Mũ xinh", priority: "P0" },
      })
      .onConflictDoNothing();
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: "test_retired_desk",
        kind: "furniture",
        name: "Bàn cũ",
        price: 100,
        footprintW: 2,
        footprintH: 1,
        retiredAt: new Date(),
        data: { priority: "P0" },
      })
      .onConflictDoNothing();

    const all = await listItems(deps);
    expect(all.items.some((i) => i.itemKey === "shelf")).toBe(true);
    expect(all.items.some((i) => i.itemKey === "test_hat_item")).toBe(true);
    expect(all.items.some((i) => i.itemKey === "test_retired_desk")).toBe(false);

    const furniture = await listItems(deps, { kind: "furniture" });
    expect(furniture.items.every((i) => i.kind === "furniture")).toBe(true);
    expect(furniture.items.some((i) => i.itemKey === "test_hat_item")).toBe(false);

    const wearables = await listItems(deps, { kind: "wearable" });
    expect(wearables.items.every((i) => i.kind === "wearable")).toBe(true);
    expect(wearables.items.some((i) => i.itemKey === "test_hat_item")).toBe(true);

    const one = await getItem(deps, "shelf");
    expect(one.itemKey).toBe("shelf");
    expect(one.kind).toBe("furniture");
    expect(one.footprint).toEqual({ tw: 1, th: 1 });

    await expect(getItem(deps, "no_such_item_key")).rejects.toMatchObject({ code: "not_found" });
  });

  test("listSpaceItems filters placed vs stored and checks membership", async () => {
    const owner = await signUp("catowner");
    const guest = await signUp("catguest");
    const outsider = await signUp("catout");

    const space = await createSpace(deps, owner.user.id, {
      name: "Xóm Đồ",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const inv = await createInvite(deps, owner.user.id, space.spaceId, {
      role: "guest",
      maxUses: 5,
      expiresInHours: 1,
    });
    await acceptInvite(deps, guest.user.id, inv.code);

    await adjustWallet(deps, {
      owner: { spaceId: space.spaceId },
      currency: "coin",
      delta: 1000,
      idempotencyKey: `seed_fund_${space.spaceId}`,
    });

    const placed = await purchaseSpaceItem(deps, {
      spaceId: space.spaceId,
      itemKey: "shelf",
      buyerId: owner.user.id,
      idempotencyKey: `buy_placed_${space.spaceId}`,
      placement: { tx: 4, ty: 5, dir: "down" },
    });
    const stored = await purchaseSpaceItem(deps, {
      spaceId: space.spaceId,
      itemKey: "projector",
      buyerId: owner.user.id,
      idempotencyKey: `buy_stored_${space.spaceId}`,
    });

    const all = await listSpaceItems(deps, guest.user.id, space.spaceId);
    expect(all.items.map((i) => i.spaceItemId)).toContain(placed.spaceItemId);
    expect(all.items.map((i) => i.spaceItemId)).toContain(stored.spaceItemId);

    const onlyStored = await listSpaceItems(deps, owner.user.id, space.spaceId, { stored: true });
    expect(onlyStored.items.map((i) => i.spaceItemId)).toEqual([stored.spaceItemId]);
    expect(onlyStored.items[0]?.stored).toBe(true);

    const onlyPlaced = await listSpaceItems(deps, owner.user.id, space.spaceId, { stored: false });
    expect(onlyPlaced.items.every((i) => !i.stored)).toBe(true);
    expect(onlyPlaced.items.map((i) => i.spaceItemId)).toContain(placed.spaceItemId);

    await expect(listSpaceItems(deps, outsider.user.id, space.spaceId)).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("listSpacePurchases paginates newest first with signed cursor and denies guests", async () => {
    const owner = await signUp("purowner");
    const guest = await signUp("purguest");

    const space = await createSpace(deps, owner.user.id, {
      name: "Xóm Mua",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const inv = await createInvite(deps, owner.user.id, space.spaceId, {
      role: "guest",
      maxUses: 5,
      expiresInHours: 1,
    });
    await acceptInvite(deps, guest.user.id, inv.code);

    await adjustWallet(deps, {
      owner: { spaceId: space.spaceId },
      currency: "coin",
      delta: 1000,
      idempotencyKey: `seed_pur_${space.spaceId}`,
    });

    const p1 = await purchaseSpaceItem(deps, {
      spaceId: space.spaceId,
      itemKey: "shelf",
      buyerId: owner.user.id,
      idempotencyKey: `pur_1_${space.spaceId}`,
    });
    const p2 = await purchaseSpaceItem(deps, {
      spaceId: space.spaceId,
      itemKey: "projector",
      buyerId: owner.user.id,
      idempotencyKey: `pur_2_${space.spaceId}`,
    });
    const p3 = await purchaseSpaceItem(deps, {
      spaceId: space.spaceId,
      itemKey: "shelf",
      buyerId: owner.user.id,
      idempotencyKey: `pur_3_${space.spaceId}`,
    });

    const page1 = await listSpacePurchases(deps, owner.user.id, space.spaceId, { limit: 2 });
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await listSpacePurchases(deps, owner.user.id, space.spaceId, {
      limit: 2,
      cursor: page1.nextCursor ?? undefined,
    });
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();

    const allIds = [...page1.items, ...page2.items].map((p) => p.spaceItemId);
    expect(allIds).toEqual([p3.spaceItemId, p2.spaceItemId, p1.spaceItemId]);
    expect(page1.items[0]?.walletOwner).toBe("space");
    expect(page1.items[0]?.buyer.userId).toBe(owner.user.id);

    await expect(listSpacePurchases(deps, guest.user.id, space.spaceId, { limit: 10 })).rejects.toMatchObject(
      {
        code: "forbidden",
      },
    );
  });
});
