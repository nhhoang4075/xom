import { parseCollabDocName, RECAP, recapText } from "@xom/core/rules";
import { isFileContentType } from "@xom/core/rules/files";
import { schema } from "@xom/db";
import type { RecapDraft, RecapSource } from "@xom/protocol";
import { and, asc, between, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { findMinutesNote } from "#src/collab/minutes-note.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { recapPeople } from "#src/social/recap-people.ts";
import {
  type EndedRecapSource,
  listAttendedSources,
  type RecapSession,
  requireRecapSession,
} from "#src/social/recap-sessions.ts";

const { boardPages, collabDocs, collabRewardUpdates, files, posts, spaceItems } = schema;

const DOC_SAVE_DELAY_MS = 10_000;

const sourceKey = ({ kind, id }: RecapSource) => `${kind}:${id}`;

async function postsOfSources(
  deps: Pick<Deps, "db">,
  sources: readonly RecapSource[],
): Promise<Map<string, string>> {
  if (sources.length === 0) return new Map();
  const rows = await deps.db
    .select({ postId: posts.id, kind: posts.recapRefKind, id: posts.recapRefId })
    .from(posts)
    .where(
      and(
        eq(posts.kind, "recap"),
        inArray(
          posts.recapRefId,
          sources.map(({ id }) => id),
        ),
        isNull(posts.deletedAt),
      ),
    );
  return new Map(rows.map(({ postId, kind, id }) => [`${kind}:${id}`, postId]));
}

export async function findRecapPost(deps: Pick<Deps, "db">, source: RecapSource): Promise<string | null> {
  return (await postsOfSources(deps, [source])).get(sourceKey(source)) ?? null;
}

async function editedDocs(deps: Pick<Deps, "db">, session: RecapSession) {
  const { source, spaceId, zone, startedAt, endedAt, attendeeIds } = session;
  if (attendeeIds.length === 0) return [];
  const rows = await deps.db
    .selectDistinct({ name: collabDocs.name, savedAt: collabDocs.updatedAt })
    .from(collabRewardUpdates)
    .innerJoin(collabDocs, eq(collabDocs.name, collabRewardUpdates.collabDocName))
    .where(
      and(
        eq(collabRewardUpdates.spaceId, spaceId),
        source.kind !== "focus_session" && zone
          ? eq(collabRewardUpdates.zoneId, zone.id)
          : inArray(collabRewardUpdates.userId, attendeeIds),
        between(collabRewardUpdates.updatedAt, startedAt, endedAt),
      ),
    )
    .orderBy(desc(collabDocs.updatedAt));
  return rows.flatMap(({ name, savedAt }) => {
    const doc = parseCollabDocName(name);
    return doc ? [{ kind: doc.kind, id: doc.collabDocId, savedAt }] : [];
  });
}

async function sessionDocs(deps: Pick<Deps, "db" | "clock">, session: RecapSession) {
  const docs = await editedDocs(deps, session);
  const noteIds = docs.filter(({ kind }) => kind === "note").map(({ id }) => id);
  const lastSaveAt = session.endedAt.getTime() + DOC_SAVE_DELAY_MS;
  const pageIds = docs
    .filter(({ kind, savedAt }) => kind === "board" && savedAt.getTime() <= lastSaveAt)
    .map(({ id }) => id);
  const [minutes, noteBoards, pages] = await Promise.all([
    session.source.kind === "meetup" ? findMinutesNote(deps, session.spaceId, session.source.id) : null,
    noteIds.length > 0
      ? deps.db.select({ id: spaceItems.id }).from(spaceItems).where(inArray(spaceItems.id, noteIds))
      : [],
    pageIds.length > 0
      ? deps.db.select({ id: boardPages.id }).from(boardPages).where(inArray(boardPages.id, pageIds))
      : [],
  ]);
  const noteBoardIds = new Set(noteBoards.map(({ id }) => id));
  const boardIds = new Set(pages.map(({ id }) => id));
  return {
    noteId: minutes ? session.source.id : (noteIds.find((id) => noteBoardIds.has(id)) ?? null),
    boardPageIds: pageIds.filter((id) => boardIds.has(id)).slice(0, RECAP.maxBoardPages),
  };
}

async function sessionFiles(deps: Pick<Deps, "db">, session: RecapSession) {
  const rows = await deps.db
    .select({ fileId: files.id, name: files.name, mime: files.mime })
    .from(files)
    .where(
      and(
        eq(files.spaceId, session.spaceId),
        eq(files.source, "upload"),
        isNull(files.zoneId),
        isNotNull(files.completedAt),
        isNull(files.deletedAt),
        inArray(files.uploadedBy, session.attendeeIds),
        between(files.createdAt, session.startedAt, session.endedAt),
      ),
    )
    .orderBy(asc(files.createdAt), asc(files.id))
    .limit(RECAP.maxFiles);
  return rows.flatMap(({ fileId, name, mime }) =>
    isFileContentType(mime) ? [{ fileId, name, contentType: mime }] : [],
  );
}

export async function getRecapDraft(
  deps: Pick<Deps, "db" | "clock">,
  userId: string,
  source: RecapSource,
): Promise<RecapDraft> {
  const session = await requireRecapSession(deps, userId, source);
  const [participants, docs, documents, postedPostId] = await Promise.all([
    recapPeople(deps, session.attendeeIds, userId),
    sessionDocs(deps, session),
    sessionFiles(deps, session),
    findRecapPost(deps, source),
  ]);
  const zoneName = session.zone?.name ?? null;
  return {
    source,
    spaceId: session.spaceId,
    title: session.title,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt.toISOString(),
    participants,
    zoneName,
    ...docs,
    files: documents,
    suggestedText: recapText({
      title: session.title,
      startedAt: session.startedAt.getTime(),
      endedAt: session.endedAt.getTime(),
      peopleCount: participants.length,
      zoneName,
      fileNames: documents.map(({ name }) => name),
    }),
    photoKeys: [],
    postedPostId,
  };
}

const newestFirst = (a: EndedRecapSource, b: EndedRecapSource) =>
  b.endedAt.getTime() - a.endedAt.getTime() || (a.source.id < b.source.id ? 1 : -1);

export async function listMyRecapDrafts(
  deps: Pick<Deps, "db" | "clock"> & { config: Pick<Deps["config"], "cursorSecret"> },
  userId: string,
  query: { cursor?: string | undefined; limit: number },
): Promise<{ items: RecapDraft[]; nextCursor: string | null }> {
  const { cursorSecret } = deps.config;
  const after = query.cursor ? await decodeCursor(cursorSecret, "recap_drafts", query.cursor) : null;
  const attended = await listAttendedSources(deps, userId);
  const posted = await postsOfSources(
    deps,
    attended.map(({ source }) => source),
  );
  const waiting = attended
    .filter(({ source }) => !posted.has(sourceKey(source)))
    .filter(({ source, endedAt }) => {
      if (!after) return true;
      const at = endedAt.toISOString();
      return at < after.sortKey || (at === after.sortKey && source.id < after.id);
    })
    .sort(newestFirst);
  const page = waiting.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: await Promise.all(page.map(({ source }) => getRecapDraft(deps, userId, source))),
    nextCursor:
      waiting.length > query.limit && last
        ? await encodeCursor(cursorSecret, "recap_drafts", {
            sortKey: last.endedAt.toISOString(),
            id: last.source.id,
          })
        : null,
  };
}
