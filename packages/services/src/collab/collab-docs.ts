import { boardDocName, type CollabDocName, parseCollabDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { findMinutesNote } from "#src/collab/minutes-note.ts";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";

const { boardPages, collabDocs, collabRewardUpdates, items, spaceItems, spaces } = schema;
const SAVE_UPDATE_LIMIT = 1000;
const PUBLISH_BATCH_LIMIT = 100;

export interface SaveCollabDocStateInput {
  name: string;
  state: Uint8Array;
  textPreview?: string;
  contributions: readonly {
    busEventId: string;
    userId: string;
    updates: { id: string; updatedAt: Date }[];
  }[];
}

export interface FoundCollabDoc extends CollabDocName {
  zoneId: string | null;
  meetupId?: string;
}

export async function findCollabDoc(
  deps: Pick<Deps, "db" | "clock">,
  name: string,
): Promise<FoundCollabDoc | null> {
  const parsed = parseCollabDocName(name);
  if (!parsed) return null;
  if (parsed.kind === "note") {
    const [noteBoard] = await deps.db
      .select({ zoneId: spaceItems.zoneId })
      .from(spaceItems)
      .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
      .innerJoin(spaces, eq(spaces.id, spaceItems.spaceId))
      .where(
        and(
          eq(spaceItems.id, parsed.collabDocId),
          eq(spaceItems.spaceId, parsed.spaceId),
          eq(items.function, "note_board"),
          isNull(spaces.deletedAt),
        ),
      );
    if (noteBoard) return { ...parsed, zoneId: noteBoard.zoneId };
    const minutes = await findMinutesNote(deps, parsed.spaceId, parsed.collabDocId);
    return minutes ? { ...parsed, ...minutes } : null;
  }
  const [page] = await deps.db
    .select({ zoneId: spaceItems.zoneId })
    .from(boardPages)
    .innerJoin(spaces, eq(spaces.id, boardPages.spaceId))
    .leftJoin(spaceItems, eq(spaceItems.boardPageId, boardPages.id))
    .where(
      and(
        eq(boardPages.id, parsed.collabDocId),
        eq(boardPages.spaceId, parsed.spaceId),
        isNull(spaces.deletedAt),
      ),
    );
  return page ? { ...parsed, zoneId: page.zoneId } : null;
}

export async function loadCollabDocState(deps: Pick<Deps, "db">, name: string): Promise<Uint8Array | null> {
  const [row] = await deps.db
    .select({ state: collabDocs.yjsState })
    .from(collabDocs)
    .where(eq(collabDocs.name, name));
  return row?.state ?? null;
}

export async function saveCollabDocState(
  deps: Pick<Deps, "db" | "clock">,
  input: SaveCollabDocStateInput,
): Promise<void> {
  const doc = await findCollabDoc(deps, input.name);
  if (!doc) throw notFound("Không tìm thấy bảng trắng hoặc ghi chú.");
  const now = deps.clock.now();
  const state = Buffer.from(input.state);
  const textPreview = input.textPreview ?? null;
  const updates = input.contributions.flatMap(({ busEventId, userId, updates }) =>
    updates.map(({ id, updatedAt }) => ({
      id,
      collabDocName: input.name,
      spaceId: doc.spaceId,
      zoneId: doc.zoneId,
      userId,
      updatedAt,
      busEventId,
    })),
  );

  await deps.db.transaction(async (tx) => {
    await tx
      .insert(collabDocs)
      .values({
        name: input.name,
        spaceId: doc.spaceId,
        kind: doc.kind,
        yjsState: state,
        textPreview,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: collabDocs.name,
        set: { yjsState: state, textPreview, updatedAt: now },
      });
    for (let i = 0; i < updates.length; i += SAVE_UPDATE_LIMIT) {
      await tx
        .insert(collabRewardUpdates)
        .values(updates.slice(i, i + SAVE_UPDATE_LIMIT))
        .onConflictDoNothing({ target: collabRewardUpdates.id });
    }
  });
}

export async function publishPendingCollabContributions(
  deps: Pick<Deps, "db" | "clock" | "eventBus">,
): Promise<void> {
  const batches = await deps.db
    .selectDistinctOn([collabRewardUpdates.busEventId], {
      busEventId: collabRewardUpdates.busEventId,
      collabDocName: collabRewardUpdates.collabDocName,
      spaceId: collabRewardUpdates.spaceId,
      zoneId: collabRewardUpdates.zoneId,
      userId: collabRewardUpdates.userId,
      updatedAt: collabRewardUpdates.updatedAt,
    })
    .from(collabRewardUpdates)
    .where(isNull(collabRewardUpdates.publishedAt))
    .orderBy(collabRewardUpdates.busEventId, desc(collabRewardUpdates.updatedAt))
    .limit(PUBLISH_BATCH_LIMIT);

  for (const batch of batches) {
    const doc = parseCollabDocName(batch.collabDocName);
    if (!doc) throw new Error("Invalid doc name in CollabRewardUpdate");
    await deps.eventBus.publish(
      {
        busEventId: batch.busEventId,
        type: "collab.contributed",
        v: 1,
        t: batch.updatedAt.getTime(),
        spaceId: batch.spaceId,
        data: { collabDocId: doc.collabDocId, kind: doc.kind, userId: batch.userId, zoneId: batch.zoneId },
      },
      { deduplicate: true },
    );
    await deps.db
      .update(collabRewardUpdates)
      .set({ publishedAt: deps.clock.now() })
      .where(
        and(eq(collabRewardUpdates.busEventId, batch.busEventId), isNull(collabRewardUpdates.publishedAt)),
      );
  }
}

export async function copyBoardState(
  deps: Pick<Deps, "db" | "clock">,
  input: { spaceId: string; fromBoardPageId: string; toBoardPageId: string; liveState?: Uint8Array | null },
): Promise<void> {
  const from = boardDocName(input.spaceId, input.fromBoardPageId);
  const state = input.liveState ?? (await loadCollabDocState(deps, from));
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
