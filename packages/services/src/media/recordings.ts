import {
  canDeleteRecording,
  canReadRecording,
  FILES,
  RECORDING_RETENTION_MS,
  SECOND_MS,
} from "@xom/core/rules";
import { recordings, users, zones } from "@xom/db/schema";
import type { CursorQuery, DownloadUrl, RecordingDto } from "@xom/protocol";
import { RECORDING_LIST_STATUSES } from "@xom/protocol/enums";
import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { isRecordingKey } from "#src/media/recording-key.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

type ReadDeps = Pick<Deps, "db" | "clock">;
const missing = () => notFound("Recording not found.");

function available(now: Date) {
  return and(
    eq(recordings.status, "ready"),
    isNull(recordings.deletedAt),
    gt(recordings.endedAt, new Date(now.getTime() - RECORDING_RETENTION_MS)),
  );
}

function listed(now: Date) {
  return and(
    inArray(recordings.status, [...RECORDING_LIST_STATUSES]),
    isNull(recordings.deletedAt),
    isNotNull(recordings.startedAt),
    gt(recordings.endedAt, new Date(now.getTime() - RECORDING_RETENTION_MS)),
  );
}

async function authorize(deps: ReadDeps, actor: string, spaceId: string) {
  const { role } = await requireMember(deps, spaceId, actor);
  if (!canReadRecording(role)) throw forbidden("Only space members can read recordings.");
  return role;
}

export async function listSpaceRecordings(
  deps: ReadDeps & { config: Pick<Deps["config"], "cursorSecret"> },
  actor: string,
  spaceId: string,
  query: z.output<typeof CursorQuery>,
): Promise<{ items: RecordingDto[]; nextCursor: string | null }> {
  await authorize(deps, actor, spaceId);
  const secret = deps.config.cursorSecret;
  const after = query.cursor ? await decodeCursor(secret, "recordings", query.cursor) : null;
  const rows = await deps.db
    .select({
      row: recordings,
      zoneName: zones.name,
      starter: {
        id: users.id,
        handle: users.handle,
        displayName: users.displayName,
        photoKey: users.photoKey,
      },
      sortKey: sql<string>`${recordings.endedAt}::text`,
    })
    .from(recordings)
    .innerJoin(zones, eq(zones.id, recordings.zoneId))
    .leftJoin(users, eq(users.id, recordings.startedBy))
    .where(
      and(
        eq(recordings.spaceId, spaceId),
        listed(deps.clock.now()),
        after
          ? sql`(${recordings.endedAt}, ${recordings.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(recordings.endedAt), desc(recordings.id))
    .limit(query.limit + 1);

  const page = rows.slice(0, query.limit);
  const items = page.map(({ row, zoneName, starter }): RecordingDto => {
    const status = row.status;
    if (status !== "processing" && status !== "ready" && status !== "failed")
      throw new Error("Unexpected listed recording status.");
    if (!row.startedAt || !row.endedAt) throw new Error("Incomplete listed recording.");
    const ready = status === "ready";
    if (ready && (row.durationMs === null || row.sizeBytes === null))
      throw new Error("Incomplete ready recording.");
    return {
      recordingId: row.id,
      status,
      spaceId,
      zoneId: row.zoneId,
      zoneName,
      startedBy: starter ? toUserSummary(starter) : null,
      startedAt: row.startedAt.toISOString(),
      endedAt: row.endedAt.toISOString(),
      durationMs:
        ready && row.durationMs !== null
          ? row.durationMs
          : Math.max(0, row.endedAt.getTime() - row.startedAt.getTime()),
      sizeBytes: ready ? row.sizeBytes : null,
      expiresAt: new Date(row.endedAt.getTime() + RECORDING_RETENTION_MS).toISOString(),
    };
  });
  const last = page.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(secret, "recordings", { sortKey: last.sortKey, id: last.row.id })
      : null;
  return { items, nextCursor };
}

async function recordingFor(deps: ReadDeps, actor: string, id: string) {
  const [row] = await deps.db
    .select()
    .from(recordings)
    .where(and(eq(recordings.id, id), available(deps.clock.now())));
  if (!row) throw missing();
  const role = await authorize(deps, actor, row.spaceId);
  return { row, role };
}

async function signRecording(
  deps: ReadDeps & Pick<Deps, "objectStore">,
  actor: string,
  id: string,
  disposition: "attachment" | "inline",
): Promise<DownloadUrl> {
  const { row } = await recordingFor(deps, actor, id);
  if (!row.endedAt || !isRecordingKey(row.spaceId, row.objectKey)) throw missing();
  const remaining = row.endedAt.getTime() + RECORDING_RETENTION_MS - deps.clock.now().getTime();
  const ttlSeconds = Math.floor(Math.min(remaining, FILES.presignedGetTtlMs) / SECOND_MS);
  if (ttlSeconds < 1) throw missing();
  const signed = await deps.objectStore.presignGet(row.objectKey, {
    contentType: "video/mp4",
    contentDisposition: `${disposition}; filename="recording-${row.id}.mp4"`,
    ttlSeconds,
  });
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}

export function getRecordingDownload(
  deps: ReadDeps & Pick<Deps, "objectStore">,
  actor: string,
  id: string,
): Promise<DownloadUrl> {
  return signRecording(deps, actor, id, "attachment");
}

export function getRecordingPlayback(
  deps: ReadDeps & Pick<Deps, "objectStore">,
  actor: string,
  id: string,
): Promise<DownloadUrl> {
  return signRecording(deps, actor, id, "inline");
}

export async function deleteRecording(deps: ReadDeps, actor: string, id: string): Promise<void> {
  const { role } = await recordingFor(deps, actor, id);
  if (!canDeleteRecording(role)) throw forbidden("Only owners and admins can delete recordings.");
  const now = deps.clock.now();
  const [deleted] = await deps.db.execute<{ id: string }>(sql`
    UPDATE ${recordings} SET deleted_at = ${now.toISOString()}::timestamptz
    WHERE ${recordings.id} = ${id} AND ${available(now)}
    RETURNING id`);
  if (!deleted) throw missing();
}
