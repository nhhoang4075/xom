import { boardDocName, parseBoardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";

const { boardPages, collabDocs, spaceItems, spaces } = schema;

export async function findBoard(deps: Pick<Deps, "db">, name: string) {
  const parsed = parseBoardDocName(name);
  if (!parsed) return null;
  const [page] = await deps.db
    .select({ zoneId: spaceItems.zoneId })
    .from(boardPages)
    .innerJoin(spaces, eq(spaces.id, boardPages.spaceId))
    .leftJoin(spaceItems, eq(spaceItems.boardPageId, boardPages.id))
    .where(
      and(
        eq(boardPages.id, parsed.boardPageId),
        eq(boardPages.spaceId, parsed.spaceId),
        isNull(spaces.deletedAt),
      ),
    );
  return page ? { ...parsed, zoneId: page.zoneId } : null;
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
      data: { collabDocId: board.boardPageId, kind: "board", userId, zoneId: board.zoneId },
    });
  }
}

export async function copyBoardState(
  deps: Pick<Deps, "db" | "clock">,
  input: { spaceId: string; fromBoardPageId: string; toBoardPageId: string; liveState?: Uint8Array | null },
): Promise<void> {
  const from = boardDocName(input.spaceId, input.fromBoardPageId);
  const state = input.liveState ?? (await loadBoardState(deps, from));
  if (!state) return;
  const now = deps.clock.now();
  const copy = Buffer.from(state);
  await deps.db
    .insert(collabDocs)
    .values({
      name: boardDocName(input.spaceId, input.toBoardPageId),
      spaceId: input.spaceId,
      kind: "board",
      yjsState: copy,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({ target: collabDocs.name, set: { yjsState: copy, updatedAt: now } });
}

export async function deleteBoardState(
  deps: Pick<Deps, "db">,
  input: { spaceId: string; boardPageId: string },
): Promise<void> {
  await deps.db
    .delete(collabDocs)
    .where(
      and(
        eq(collabDocs.name, boardDocName(input.spaceId, input.boardPageId)),
        eq(collabDocs.spaceId, input.spaceId),
      ),
    );
}
