import { boardDocName, noteDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import type { CollabDoc } from "@xom/protocol";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { collabDocs, items, spaceItems } = schema;

const ITEM_FUNCTION_OF = { board: "whiteboard", note: "note_board" } as const;

export async function listCollabDocs(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  opts: { kind?: CollabDoc["kind"] | undefined; cursor?: string | undefined; limit: number },
): Promise<{ items: CollabDoc[]; nextCursor: string | null }> {
  await requireMember(deps, spaceId, actorId);
  let after: { at: string; id: string } | null = null;
  if (opts.cursor) {
    const c = await decodeCursor(deps.config.cursorSecret, "collab_docs", opts.cursor);
    after = { at: c.sortKey, id: c.id };
  }
  const rows = await deps.db
    .select({
      id: spaceItems.id,
      fn: items.function,
      zoneId: spaceItems.zoneId,
      templateObjectKey: spaceItems.templateObjectKey,
      title: items.name,
      createdAt: spaceItems.createdAt,
      createdAtRaw: sql<string>`${spaceItems.createdAt}::text`,
      boardPageId: spaceItems.boardPageId,
      savedAt: collabDocs.updatedAt,
      textPreview: collabDocs.textPreview,
    })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .leftJoin(
      collabDocs,
      sql`${collabDocs.name} = 'space/' || ${spaceItems.spaceId}::text || CASE WHEN ${items.function} = 'note_board' THEN '/note/' || ${spaceItems.id}::text ELSE '/board/' || ${spaceItems.boardPageId}::text END`,
    )
    .where(
      and(
        eq(spaceItems.spaceId, spaceId),
        opts.kind
          ? eq(items.function, ITEM_FUNCTION_OF[opts.kind])
          : inArray(items.function, Object.values(ITEM_FUNCTION_OF)),
        after
          ? sql`(${spaceItems.createdAt}, ${spaceItems.id}) > (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(asc(spaceItems.createdAt), asc(spaceItems.id))
    .limit(opts.limit + 1);
  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > opts.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "collab_docs", {
          sortKey: last.createdAtRaw,
          id: last.id,
        })
      : null;
  return {
    items: pageRows.map((r) => ({
      collabDocId: r.boardPageId ?? r.id,
      kind: r.fn === "note_board" ? "note" : "board",
      name:
        r.fn === "note_board"
          ? noteDocName(spaceId, r.id)
          : r.boardPageId
            ? boardDocName(spaceId, r.boardPageId)
            : "",
      title: r.title,
      spaceItemId: r.id,
      boardPageId: r.boardPageId,
      templateObjectKey: r.templateObjectKey,
      zoneId: r.zoneId,
      textPreview: r.textPreview ?? "",
      updatedAt: (r.savedAt ?? r.createdAt).toISOString(),
    })),
    nextCursor,
  };
}
