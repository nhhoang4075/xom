import { schema } from "@xom/db";
import type { ListUserItemsResponse, UserItem } from "@xom/protocol";
import { and, desc, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { requireProfileUser } from "./profile.ts";

const { items, userItems } = schema;
const newestFirst = [desc(userItems.createdAt), desc(userItems.id)];

export async function listUserItems(deps: Pick<Deps, "db">, userId: string): Promise<ListUserItemsResponse> {
  await requireProfileUser(deps, userId);
  const rows = await deps.db
    .select({ itemKey: userItems.itemKey })
    .from(userItems)
    .innerJoin(items, eq(items.itemKey, userItems.itemKey))
    .where(and(eq(userItems.userId, userId), eq(items.kind, "wearable")))
    .orderBy(...newestFirst);
  return { items: rows };
}

export async function listMyItems(deps: Pick<Deps, "db">, userId: string): Promise<{ items: UserItem[] }> {
  const rows = await deps.db
    .select({ id: userItems.id, itemKey: userItems.itemKey, createdAt: userItems.createdAt })
    .from(userItems)
    .where(eq(userItems.userId, userId))
    .orderBy(...newestFirst);
  return {
    items: rows.map((row) => ({
      userItemId: row.id,
      itemKey: row.itemKey,
      acquiredAt: row.createdAt.toISOString(),
    })),
  };
}
