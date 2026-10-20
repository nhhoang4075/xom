/** Rows inserted straight through the schema, for suites that test a use case without going through the others. */
import type { Db } from "@xom/db";
import { schema } from "#test/db.ts";

const uid = () => Bun.randomUUIDv7();
let n = 0;

/** A user row; returns its id. */
export async function makeUser(db: Db, name = "user"): Promise<string> {
  const id = uid();
  n++;
  await db
    .insert(schema.users)
    .values({ id, handle: `${name}_${n}`, email: `${name}${n}@ex.vn`, displayName: name });
  return id;
}

/** A private space owned by `ownerId` (the owner is a member). */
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

/** Furniture rows the purchase tests buy: `shelf` 150 coins and `projector` 300 coins. */
export async function seedTestItems(db: Db): Promise<void> {
  const base = { kind: "furniture" as const, footprintW: 1, footprintH: 1 };
  await db
    .insert(schema.items)
    .values([
      { ...base, itemKey: "shelf", name: "Kệ", price: 150 },
      { ...base, itemKey: "projector", name: "Máy chiếu", price: 300 },
    ])
    .onConflictDoNothing();
}
