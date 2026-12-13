import { schema } from "@xom/db";
import type { UserItem } from "@xom/protocol";
import { desc, eq } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { userItems } = schema;

export async function listMyItems(deps: Pick<Deps, "db">, userId: string): Promise<{ items: UserItem[] }> {
  const rows = await deps.db
    .select({ id: userItems.id, itemKey: userItems.itemKey, createdAt: userItems.createdAt })
    .from(userItems)
    .where(eq(userItems.userId, userId))
    .orderBy(desc(userItems.createdAt), desc(userItems.id));
  return {
    items: rows.map((row) => ({
      userItemId: row.id,
      itemKey: row.itemKey,
      acquiredAt: row.createdAt.toISOString(),
    })),
  };
}
