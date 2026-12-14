import { describe, expect, test } from "bun:test";
import { listMyItems } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("users_my_items");

describe("listMyItems", () => {
  test("a user who owns nothing gets an empty list", async () => {
    const userId = await makeUser(deps.db, "noitems");
    expect(await listMyItems(deps, userId)).toEqual({ items: [] });
  });

  test("lists only the caller's items, newest first, a retired style included", async () => {
    await deps.db
      .insert(schema.items)
      .values([
        {
          itemKey: "hair_retired_test",
          kind: "wearable",
          layer: "hair",
          name: "Tóc cũ",
          price: 40,
          retiredAt: new Date("2026-12-01T00:00:00Z"),
        },
        { itemKey: "hair_26", kind: "wearable", layer: "hair", name: "Kiểu tóc", price: 50 },
      ])
      .onConflictDoNothing();
    const userId = await makeUser(deps.db, "owner");
    const otherId = await makeUser(deps.db, "other");
    const [older] = await deps.db
      .insert(schema.userItems)
      .values({ userId, itemKey: "hair_retired_test", createdAt: new Date("2026-12-02T08:00:00Z") })
      .returning({ id: schema.userItems.id });
    const [newer] = await deps.db
      .insert(schema.userItems)
      .values({ userId, itemKey: "hair_26", createdAt: new Date("2026-12-10T08:00:00Z") })
      .returning({ id: schema.userItems.id });
    await deps.db.insert(schema.userItems).values({ userId: otherId, itemKey: "hair_26" });
    if (!older || !newer) throw new Error("user_items rows were not inserted");

    expect(await listMyItems(deps, userId)).toEqual({
      items: [
        { userItemId: newer.id, itemKey: "hair_26", acquiredAt: "2026-12-10T08:00:00.000Z" },
        { userItemId: older.id, itemKey: "hair_retired_test", acquiredAt: "2026-12-02T08:00:00.000Z" },
      ],
    });
  });
});
