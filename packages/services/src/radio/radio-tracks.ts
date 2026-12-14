import { RADIO_UPLOAD_MAX_BYTES, radioTrackDurationMs } from "@xom/core/rules/radio-audio";
import { type DbOrTx, schema } from "@xom/db";
import {
  type CreateRadioTrackRequest,
  RadioDiscTrack,
  type RadioPlaylist,
  type RadioTrack,
} from "@xom/protocol";
import { and, asc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { getRadioDiscAudio } from "#src/economy/radio-discs.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { sha256Hex } from "#src/shared/hash.ts";

const { radioDiscs, radioDiscUnlocks, radioTracks, spaceMembers, spaces } = schema;
const UPLOAD_SECONDS = 5 * 60;
const STREAM_SECONDS = 60 * 60;
const CAPACITY = 20;
export const DEFAULT_TRACK = {
  kind: "built_in",
  trackId: "chill-lofi",
  title: "Chill Lofi",
  durationMs: 137_484,
  position: 0,
} as const;
type Track = typeof radioTracks.$inferSelect;
type WriteDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus">;

export const radioStagingKey = (objectKey: string) => `radio-staging/${objectKey}`;

async function checkRole(db: DbOrTx, actorId: string, spaceId: string, manage: boolean) {
  const [member] = await db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(
      and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, actorId), isNull(spaces.deletedAt)),
    );
  if (!member || member.role === "guest") throw forbidden();
  if (manage && member.role !== "owner" && member.role !== "admin") throw forbidden();
}

async function lockSpace(db: DbOrTx, spaceId: string) {
  const [space] = await db
    .select({ id: spaces.id })
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .for("update");
  if (!space) throw notFound("Không tìm thấy xóm.");
}

async function findTrack(db: DbOrTx, trackId: string, lock = false) {
  const query = db.select().from(radioTracks).where(eq(radioTracks.id, trackId));
  const [track] = await (lock ? query.for("update") : query);
  if (!track || track.deletedAt) throw notFound("Không tìm thấy bài nhạc.");
  return track;
}

function requireUpload(row: Track): asserts row is Track & {
  objectKey: string;
  mimeType: RadioTrack["mimeType"];
  sizeBytes: number;
} {
  if (row.discId !== null || row.objectKey === null || row.mimeType === null || row.sizeBytes === null)
    throw forbidden();
}

function asRadioTrack(row: Track): RadioTrack {
  requireUpload(row);
  if (row.durationMs === null || row.position === null) throw new Error("track is not finalized");
  return {
    kind: "uploaded",
    trackId: row.id,
    title: row.title,
    mimeType: row.mimeType,
    durationMs: row.durationMs,
    position: row.position,
  };
}

export async function readRadioPlaylist(db: DbOrTx, spaceId: string): Promise<RadioPlaylist> {
  const rows = await db
    .select({ track: radioTracks, artist: radioDiscs.artist })
    .from(radioTracks)
    .leftJoin(radioDiscs, eq(radioDiscs.id, radioTracks.discId))
    .where(
      and(eq(radioTracks.spaceId, spaceId), isNull(radioTracks.deletedAt), isNotNull(radioTracks.position)),
    )
    .orderBy(asc(radioTracks.position), asc(radioTracks.id));
  const tracks = rows.map(({ track, artist }): RadioTrack | RadioDiscTrack => {
    if (track.discId === null) return asRadioTrack(track);
    if (artist === null || track.position === null || track.durationMs === null)
      throw new Error("invalid disc playlist entry");
    return {
      kind: "disc",
      trackId: track.id,
      discId: track.discId,
      title: track.title,
      artist,
      durationMs: track.durationMs,
      position: track.position,
    };
  });
  const items = [DEFAULT_TRACK, ...tracks];
  const hash = await sha256Hex(
    JSON.stringify(items.map((item) => [item.trackId, item.position, item.durationMs])),
  );
  return { items, playlistRevision: hash.slice(0, 32) };
}

async function publish(deps: WriteDeps, spaceId: string, playlistRevision: string) {
  await deps.eventBus.publish({
    type: "radio.playlist_changed",
    busEventId: deps.ids.uuid(),
    spaceId,
    v: 1,
    t: deps.clock.now().getTime(),
    data: { playlistRevision },
  });
}

export async function addRadioDiscTrack(deps: WriteDeps, actorId: string, spaceId: string, discId: string) {
  const result = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, spaceId);
    await checkRole(tx, actorId, spaceId, true);
    const [disc] = await tx
      .select({ title: radioDiscs.title, durationMs: radioDiscs.durationMs })
      .from(radioDiscUnlocks)
      .innerJoin(radioDiscs, eq(radioDiscs.id, radioDiscUnlocks.discId))
      .where(and(eq(radioDiscUnlocks.spaceId, spaceId), eq(radioDiscUnlocks.discId, discId)));
    if (!disc) throw forbidden("Xóm chưa sở hữu đĩa nhạc này.");
    const playlist = await readRadioPlaylist(tx, spaceId);
    if (playlist.items.some((item) => item.kind === "disc" && item.discId === discId))
      return { playlist, added: false };
    if (disc.durationMs === null) throw conflict("Đĩa nhạc chưa có thông tin thời lượng.");
    const title = RadioDiscTrack.shape.title.safeParse(disc.title);
    if (!title.success) throw conflict("Tên đĩa nhạc không phù hợp với danh sách phát.");
    await tx.insert(radioTracks).values({
      id: deps.ids.uuid(),
      spaceId,
      discId,
      title: title.data,
      durationMs: disc.durationMs,
      position: playlist.items.length,
      createdAt: deps.clock.now(),
    });
    return { playlist: await readRadioPlaylist(tx, spaceId), added: true };
  });
  if (result.added) await publish(deps, spaceId, result.playlist.playlistRevision);
  return result.playlist;
}

export async function createRadioTrack(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore" | "rateLimiter">,
  actorId: string,
  spaceId: string,
  input: CreateRadioTrackRequest,
) {
  await checkRole(deps.db, actorId, spaceId, true);
  const now = deps.clock.now();
  const activeSince = new Date(now.getTime() - UPLOAD_SECONDS * 1000);
  const track = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, spaceId);
    await checkRole(tx, actorId, spaceId, true);
    const quota = await deps.rateLimiter.consume({
      key: `radio-upload:${spaceId}`,
      policyName: "radio-upload",
      limit: 10,
      windowSeconds: 3600,
    });
    if (!quota.allowed)
      throw new AppError("rate_limited", "Xóm đã đạt giới hạn tải nhạc trong giờ này.", {
        retryAfterMs: quota.retryAfterMs,
      });
    const active = await tx
      .select({ id: radioTracks.id })
      .from(radioTracks)
      .where(
        and(
          eq(radioTracks.spaceId, spaceId),
          isNull(radioTracks.discId),
          isNull(radioTracks.deletedAt),
          or(isNotNull(radioTracks.position), gt(radioTracks.createdAt, activeSince)),
        ),
      )
      .limit(CAPACITY);
    if (active.length >= CAPACITY) throw conflict("Danh sách phát đã đủ 20 bài hoặc đang có lượt tải lên.");
    const id = deps.ids.uuid();
    const objectKey = `spaces/${spaceId}/radio/${id}.${input.mimeType === "audio/mpeg" ? "mp3" : "m4a"}`;
    await tx.insert(radioTracks).values({
      id,
      spaceId,
      objectKey,
      uploadedBy: actorId,
      createdAt: now,
      ...input,
    });
    return { id, objectKey };
  });
  const store = deps.objectStore;
  const sign = store.presignPutExact?.bind(store) ?? store.presignPut.bind(store);
  const { url, headers } = await sign(
    radioStagingKey(track.objectKey),
    input.mimeType,
    input.sizeBytes,
    UPLOAD_SECONDS,
  );
  return { trackId: track.id, uploadUrl: url, uploadHeaders: headers };
}

export async function completeRadioTrack(
  deps: WriteDeps & Pick<Deps, "objectStore">,
  actorId: string,
  trackId: string,
) {
  const initial = await findTrack(deps.db, trackId);
  await checkRole(deps.db, actorId, initial.spaceId, true);
  requireUpload(initial);
  if (initial.uploadedBy !== actorId) throw forbidden("Chỉ người tải lên mới có thể xác nhận bài nhạc.");
  if (initial.position !== null) {
    await publish(
      deps,
      initial.spaceId,
      (await readRadioPlaylist(deps.db, initial.spaceId)).playlistRevision,
    );
    return asRadioTrack(initial);
  }
  const staging = radioStagingKey(initial.objectKey);
  const now = deps.clock.now();
  if (now.getTime() - initial.createdAt.getTime() >= UPLOAD_SECONDS * 1000)
    throw conflict("Lượt tải lên đã hết hạn.");
  const meta = await deps.objectStore.head(staging);
  if (!meta || meta.sizeBytes !== initial.sizeBytes || meta.sizeBytes > RADIO_UPLOAD_MAX_BYTES)
    throw new AppError("validation_failed", "Kích thước tệp nhạc không khớp hoặc chưa tải xong.");
  const bytes = await deps.objectStore.readHead(staging, initial.sizeBytes);
  if (!bytes || bytes.length !== initial.sizeBytes)
    throw new AppError("validation_failed", "Không đọc đủ dữ liệu bài nhạc.");
  const durationMs = radioTrackDurationMs(initial.mimeType, bytes, bytes.length);
  if (durationMs === null)
    throw new AppError(
      "file_type_not_allowed",
      "Tệp nhạc không hợp lệ hoặc không dài từ 10 giây đến 15 phút.",
    );
  const result = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, initial.spaceId);
    await checkRole(tx, actorId, initial.spaceId, true);
    const row = await findTrack(tx, trackId, true);
    requireUpload(row);
    if (row.uploadedBy !== actorId) throw forbidden();
    if (row.position !== null)
      return {
        track: asRadioTrack(row),
        revision: (await readRadioPlaylist(tx, row.spaceId)).playlistRevision,
      };
    if (deps.clock.now().getTime() - row.createdAt.getTime() >= UPLOAD_SECONDS * 1000)
      throw conflict("Lượt tải lên đã hết hạn.");
    const current = await readRadioPlaylist(tx, row.spaceId);
    if (current.items.filter((item) => item.kind === "uploaded").length >= CAPACITY)
      throw conflict("Danh sách phát đã đủ 20 bài.");
    if (!deps.objectStore.put) throw new Error("object store does not support verified radio uploads");
    await deps.objectStore.put(row.objectKey, bytes, { contentType: row.mimeType });
    const position = current.items.length;
    const [saved] = await tx
      .update(radioTracks)
      .set({ durationMs, position })
      .where(eq(radioTracks.id, row.id))
      .returning();
    if (!saved) throw new Error("radio track disappeared");
    return {
      track: asRadioTrack(saved),
      revision: (await readRadioPlaylist(tx, row.spaceId)).playlistRevision,
    };
  });
  await Promise.all([
    publish(deps, initial.spaceId, result.revision),
    deps.objectStore.delete(staging).catch(() => {}),
  ]);
  return result.track;
}

export async function listRadioTracks(deps: Pick<Deps, "db">, actorId: string, spaceId: string) {
  await checkRole(deps.db, actorId, spaceId, false);
  return readRadioPlaylist(deps.db, spaceId);
}

export async function orderRadioTracks(
  deps: WriteDeps,
  actorId: string,
  spaceId: string,
  trackIds: readonly string[],
) {
  const result = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, spaceId);
    await checkRole(tx, actorId, spaceId, true);
    const current = await readRadioPlaylist(tx, spaceId);
    const editable = new Set(current.items.slice(1).map((item) => item.trackId));
    if (
      trackIds.length !== editable.size ||
      new Set(trackIds).size !== editable.size ||
      trackIds.some((id) => !editable.has(id))
    )
      throw conflict("Danh sách phát đã đổi. Hãy tải lại.");
    for (const [index, id] of trackIds.entries()) {
      await tx
        .update(radioTracks)
        .set({ position: index + 1 })
        .where(eq(radioTracks.id, id));
    }
    return readRadioPlaylist(tx, spaceId);
  });
  await publish(deps, spaceId, result.playlistRevision);
  return result;
}

export async function deleteRadioTrack(deps: WriteDeps, actorId: string, trackId: string) {
  const initial = await findTrack(deps.db, trackId);
  const result = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, initial.spaceId);
    await checkRole(tx, actorId, initial.spaceId, true);
    const row = await findTrack(tx, trackId, true);
    if (row.position === null) throw notFound("Bài nhạc chưa có trong danh sách phát.");
    await tx
      .update(radioTracks)
      .set({ deletedAt: deps.clock.now(), position: null })
      .where(eq(radioTracks.id, row.id));
    const current = await readRadioPlaylist(tx, row.spaceId);
    for (const [index, item] of current.items.slice(1).entries()) {
      await tx
        .update(radioTracks)
        .set({ position: index + 1 })
        .where(eq(radioTracks.id, item.trackId));
    }
    return readRadioPlaylist(tx, row.spaceId);
  });
  await publish(deps, initial.spaceId, result.playlistRevision);
}

export async function getRadioTrackStream(
  deps: Pick<Deps, "db" | "objectStore">,
  actorId: string,
  trackId: string,
) {
  const row = await findTrack(deps.db, trackId);
  await checkRole(deps.db, actorId, row.spaceId, false);
  if (row.position === null) throw notFound("Bài nhạc chưa có trong danh sách phát.");
  if (row.discId !== null) return getRadioDiscAudio(deps, actorId, row.spaceId, row.discId, "full");
  requireUpload(row);
  const signed = await deps.objectStore.presignGet(row.objectKey, {
    contentType: row.mimeType,
    contentDisposition: "inline",
    ttlSeconds: STREAM_SECONDS,
  });
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}
