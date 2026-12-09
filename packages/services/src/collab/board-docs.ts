import { parseBoardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";

const { collabDocs, items, spaceItems, spaces } = schema;

export async function findBoard(deps: Pick<Deps, "db">, name: string) {
  const parsed = parseBoardDocName(name);
  if (!parsed) return null;
  const [item] = await deps.db
    .select({ zoneId: spaceItems.zoneId })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .innerJoin(spaces, eq(spaces.id, spaceItems.spaceId))
    .where(
      and(
        eq(spaceItems.id, parsed.spaceItemId),
        eq(spaceItems.spaceId, parsed.spaceId),
        eq(items.function, "whiteboard"),
        isNull(spaces.deletedAt),
      ),
    );
  return item ? { ...parsed, zoneId: item.zoneId } : null;
}

export async function loadBoardState(deps: Pick<Deps, "db">, name: string): Promise<Uint8Array | null> {
  const [row] = await deps.db
    .select({ state: collabDocs.yjsState })
    .from(collabDocs)
    .where(eq(collabDocs.name, name));
  return row?.state ?? null;
}

export async function saveBoardState(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  input: { name: string; state: Uint8Array; contributorIds: readonly string[] },
): Promise<void> {
  const board = await findBoard(deps, input.name);
  if (!board) throw notFound("Không tìm thấy bảng trắng.");
  const now = deps.clock.now();
  const state = Buffer.from(input.state);
  await deps.db
    .insert(collabDocs)
    .values({
      name: input.name,
      spaceId: board.spaceId,
      kind: "board",
      yjsState: state,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({ target: collabDocs.name, set: { yjsState: state, updatedAt: now } });
  for (const userId of input.contributorIds) {
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "collab.contributed",
      v: 1,
      t: now.getTime(),
      spaceId: board.spaceId,
      data: { collabDocId: board.spaceItemId, kind: "board", userId, zoneId: board.zoneId },
    });
  }
}
