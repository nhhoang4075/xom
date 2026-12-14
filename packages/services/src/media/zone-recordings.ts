import type { RecorderItem } from "@xom/core/sim";
import { schema } from "@xom/db";
import type { EGRESS_OUTCOMES, RECORDING_END_REASONS, RECORDING_STATUSES } from "@xom/protocol/enums";
import { RECORDING_MAX_MS } from "@xom/protocol/realtime";
import { and, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { recordings, spaceItems, items, meetups } = schema;

export type RecordingStatus = (typeof RECORDING_STATUSES)[number];
export type RecordingEndReason = (typeof RECORDING_END_REASONS)[number];
export type EgressOutcome = (typeof EGRESS_OUTCOMES)[number];

export interface LiveRecording {
  id: string;
  spaceId: string;
  zoneId: string;
  spaceItemId: string;
  startedBy: string | null;
  status: "pending" | "recording";
  egressId: string | null;
}

export async function loadRecorderItem(
  deps: Pick<Deps, "db">,
  v: { spaceId: string; spaceItemId: string; userId: string; at: Date },
): Promise<RecorderItem | null> {
  const [item] = await deps.db
    .select({ zoneId: spaceItems.zoneId, storedAt: spaceItems.storedAt })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .where(
      and(
        eq(spaceItems.id, v.spaceItemId),
        eq(spaceItems.spaceId, v.spaceId),
        eq(items.function, "recorder"),
      ),
    );
  if (!item || item.storedAt !== null) return null;
  if (item.zoneId === null) return { zoneId: null, isLiveMeetupHost: false };
  const [live] = await deps.db
    .select({ id: meetups.id })
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, v.spaceId),
        eq(meetups.zoneId, item.zoneId),
        eq(meetups.hostId, v.userId),
        isNull(meetups.cancelledAt),
        isNull(meetups.rrule),
        lte(meetups.startsAt, v.at),
        gt(meetups.endsAt, v.at),
      ),
    )
    .limit(1);
  return { zoneId: item.zoneId, isLiveMeetupHost: live !== undefined };
}

export async function insertPendingRecording(
  deps: Pick<Deps, "db">,
  v: {
    id: string;
    spaceId: string;
    zoneId: string;
    spaceItemId: string;
    startedBy: string;
    objectKey: string;
  },
): Promise<void> {
  await deps.db.insert(recordings).values({ ...v, status: "pending" });
}

export async function cancelPendingRecording(
  deps: Pick<Deps, "db">,
  v: { id: string; reason: "declined" | "expired" | "emptied" },
): Promise<boolean> {
  const rows = await deps.db
    .update(recordings)
    .set({ status: "cancelled", endReason: v.reason })
    .where(and(eq(recordings.id, v.id), eq(recordings.status, "pending")))
    .returning({ id: recordings.id });
  return rows.length > 0;
}

export async function failRecordingStart(deps: Pick<Deps, "db">, v: { id: string }): Promise<boolean> {
  const rows = await deps.db
    .update(recordings)
    .set({ status: "failed", endReason: "failed" })
    .where(and(eq(recordings.id, v.id), eq(recordings.status, "pending")))
    .returning({ id: recordings.id });
  return rows.length > 0;
}

export async function markRecordingStarted(
  deps: Pick<Deps, "db">,
  v: { id: string; egressId: string; startedAt: Date },
): Promise<boolean> {
  const rows = await deps.db
    .update(recordings)
    .set({ status: "recording", egressId: v.egressId, startedAt: v.startedAt })
    .where(and(eq(recordings.id, v.id), eq(recordings.status, "pending")))
    .returning({ id: recordings.id });
  return rows.length > 0;
}

export type RecordingStopped = { applied: true } | { applied: false; endReason: RecordingEndReason | null };

export async function markRecordingStopped(
  deps: Pick<Deps, "db">,
  v: { id: string; endedAt: Date; reason: "stopped" | "emptied" | "time_limit" },
): Promise<RecordingStopped> {
  const rows = await deps.db
    .update(recordings)
    .set({ status: "processing", endedAt: v.endedAt, endReason: v.reason })
    .where(and(eq(recordings.id, v.id), eq(recordings.status, "recording")))
    .returning({ id: recordings.id });
  if (rows.length > 0) return { applied: true };
  const [row] = await deps.db
    .select({ endReason: recordings.endReason })
    .from(recordings)
    .where(eq(recordings.id, v.id));
  return { applied: false, endReason: row?.endReason ?? null };
}

export async function listLiveRecordings(deps: Pick<Deps, "db">): Promise<LiveRecording[]> {
  const rows = await deps.db
    .select({
      id: recordings.id,
      spaceId: recordings.spaceId,
      zoneId: recordings.zoneId,
      spaceItemId: recordings.spaceItemId,
      startedBy: recordings.startedBy,
      status: recordings.status,
      egressId: recordings.egressId,
    })
    .from(recordings)
    .where(inArray(recordings.status, ["pending", "recording"]));
  return rows.flatMap((row) =>
    row.status === "pending" || row.status === "recording" ? [{ ...row, status: row.status }] : [],
  );
}

export interface RecordingForEgress {
  id: string;
  spaceId: string;
  zoneId: string;
  spaceItemId: string;
  status: RecordingStatus;
  egressId: string | null;
}

export async function loadRecordingForEgress(
  deps: Pick<Deps, "db">,
  recordingId: string,
): Promise<RecordingForEgress | null> {
  const [row] = await deps.db
    .select({
      id: recordings.id,
      spaceId: recordings.spaceId,
      zoneId: recordings.zoneId,
      spaceItemId: recordings.spaceItemId,
      status: recordings.status,
      egressId: recordings.egressId,
    })
    .from(recordings)
    .where(eq(recordings.id, recordingId));
  return row ?? null;
}

export type EgressFinish =
  | { kind: "ignored"; status: RecordingStatus | null }
  | {
      kind: "finished";
      status: "ready" | "failed";
      endedByProvider: boolean;
      endReason: RecordingEndReason | null;
      spaceId: string;
      zoneId: string;
      spaceItemId: string;
    };

export async function finishRecordingEgress(
  deps: Pick<Deps, "db">,
  v: {
    recordingId: string;
    egressId: string;
    outcome: EgressOutcome;
    sizeBytes: number | null;
    durationMs: number | null;
    at: Date;
  },
): Promise<EgressFinish> {
  const row = await loadRecordingForEgress(deps, v.recordingId);
  if (!row || row.egressId !== v.egressId) return { kind: "ignored", status: row?.status ?? null };
  const playable =
    v.outcome !== "failed" &&
    v.sizeBytes !== null &&
    v.durationMs !== null &&
    v.durationMs <= RECORDING_MAX_MS;
  const where = (status: RecordingStatus) => and(eq(recordings.id, row.id), eq(recordings.status, status));
  const ids = { spaceId: row.spaceId, zoneId: row.zoneId, spaceItemId: row.spaceItemId };

  if (row.status === "recording") {
    if (v.outcome === "complete") return { kind: "ignored", status: row.status };
    const endReason = playable ? "limit_reached" : "failed";
    const updated = await deps.db
      .update(recordings)
      .set(
        playable
          ? {
              status: "ready",
              endedAt: v.at,
              endReason,
              sizeBytes: v.sizeBytes,
              durationMs: v.durationMs,
            }
          : { status: "failed", endedAt: v.at, endReason },
      )
      .where(where("recording"))
      .returning({ id: recordings.id });
    if (updated.length === 0) return { kind: "ignored", status: row.status };
    return {
      kind: "finished",
      status: playable ? "ready" : "failed",
      endedByProvider: true,
      endReason,
      ...ids,
    };
  }

  if (row.status === "processing") {
    const updated = await deps.db
      .update(recordings)
      .set(
        playable
          ? { status: "ready", sizeBytes: v.sizeBytes, durationMs: v.durationMs }
          : { status: "failed" },
      )
      .where(where("processing"))
      .returning({ endReason: recordings.endReason });
    const first = updated[0];
    if (!first) return { kind: "ignored", status: row.status };
    return {
      kind: "finished",
      status: playable ? "ready" : "failed",
      endedByProvider: false,
      endReason: first.endReason,
      ...ids,
    };
  }

  return { kind: "ignored", status: row.status };
}
