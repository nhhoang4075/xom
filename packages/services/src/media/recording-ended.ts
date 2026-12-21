import type { EgressEndReport } from "@xom/core/ports/recorder";
import { recordings } from "@xom/db/schema";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { RECORDING_MAX_MS } from "@xom/protocol/realtime";
import { eq } from "drizzle-orm";
import { isRecordingKey } from "#src/media/recording-key.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

const NS_PER_MS = 1_000_000n;

export function egressEndedData(
  row: { id: string; spaceId: string; zoneId: string; objectKey: string },
  report: EgressEndReport,
) {
  if (report.roomName !== `zone-${row.zoneId}` || !isRecordingKey(row.spaceId, row.objectKey))
    throw new AppError("bad_request", "Egress does not match the recording.");
  if (report.kind === "unsupported") throw new AppError("unavailable", "Unsupported egress result.");
  const fileReport = report.kind === "complete" || report.kind === "limit_reached" ? report : null;
  if (fileReport) {
    if (fileReport.objectKey !== row.objectKey)
      throw new AppError("bad_request", "Unexpected recording object.");
    if (fileReport.durationNs > BigInt(RECORDING_MAX_MS) * NS_PER_MS)
      throw new AppError("unavailable", "Recording duration exceeds the database limit.");
    if (
      fileReport.durationNs <= 0n ||
      fileReport.sizeBytes <= 0n ||
      fileReport.sizeBytes > BigInt(Number.MAX_SAFE_INTEGER)
    )
      throw new AppError("unavailable", "Incomplete recording metadata.");
  }
  return {
    recordingId: row.id,
    egressId: report.egressId,
    outcome: report.kind,
    sizeBytes: fileReport ? Number(fileReport.sizeBytes) : null,
    durationMs: fileReport ? Number(fileReport.durationNs / NS_PER_MS) : null,
  };
}

export async function publishRecordingEnded(
  deps: Pick<Deps, "db" | "clock" | "eventBus">,
  report: EgressEndReport,
) {
  const [row] = await deps.db.select().from(recordings).where(eq(recordings.egressId, report.egressId));
  if (!row || row.deletedAt || (row.status !== "recording" && row.status !== "processing")) return;
  const data = egressEndedData(row, report);
  await deps.eventBus.publish(
    {
      busEventId: row.id,
      type: "recording.egress_ended",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId: row.spaceId,
      data,
    },
    { deduplicate: true },
  );
}
