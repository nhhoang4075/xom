import type { Db } from "@xom/db";
import { eq } from "drizzle-orm";
import { schema } from "#test/db.ts";

const uid = () => Bun.randomUUIDv7();
let n = 0;

export async function makeUser(db: Db, name = "user"): Promise<string> {
  const id = uid();
  n++;
  await db
    .insert(schema.users)
    .values({ id, handle: `${name}_${n}`, email: `${name}${n}@ex.vn`, displayName: name });
  return id;
}

export async function makeSpace(db: Db, ownerId: string): Promise<string> {
  const spaceId = uid();
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.spaces)
      .values({ id: spaceId, name: "Xóm test", templateKey: "team_office", createdBy: ownerId });
    await tx.insert(schema.spaceMembers).values({ spaceId, userId: ownerId, role: "owner" });
  });
  return spaceId;
}

export async function seedTestItems(db: Db): Promise<void> {
  const base = { kind: "furniture" as const, footprintW: 1, footprintH: 1 };
  await db
    .insert(schema.items)
    .values([
      { ...base, itemKey: "shelf", name: "Kệ", price: 150 },
      { ...base, itemKey: "projector", name: "Máy chiếu", price: 300 },
    ])
    .onConflictDoUpdate({ target: schema.items.itemKey, set: { retiredAt: null } });
}

export async function attachBoardPage(
  db: Db,
  spaceId: string,
  spaceItemId: string,
  name = "Trang",
): Promise<string> {
  await db.insert(schema.boardPages).values({ id: spaceItemId, spaceId, name });
  await db
    .update(schema.spaceItems)
    .set({ boardPageId: spaceItemId })
    .where(eq(schema.spaceItems.id, spaceItemId));
  return spaceItemId;
}
