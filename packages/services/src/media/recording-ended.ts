import { recordings } from "@xom/db/schema";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { RECORDING_MAX_MS } from "@xom/protocol/realtime";
import { eq } from "drizzle-orm";
import { isRecordingKey } from "#src/media/recording-key.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

type EgressReport = { egressId: string; roomName: string } & (
  | { kind: "complete"; objectKey: string; sizeBytes: bigint; durationNs: bigint }
  | { kind: "failed" | "limit" | "unsupported" }
);

const NS_PER_MS = 1_000_000n;

export async function publishRecordingEnded(
  deps: Pick<Deps, "db" | "clock" | "eventBus">,
  report: EgressReport,
) {
  const [row] = await deps.db.select().from(recordings).where(eq(recordings.egressId, report.egressId));
  if (!row || row.deletedAt || (row.status !== "recording" && row.status !== "processing")) return;
  if (report.roomName !== `zone-${row.zoneId}` || !isRecordingKey(row.spaceId, row.objectKey))
    throw new AppError("bad_request", "Egress does not match the recording.");
  if (report.kind === "limit") throw new AppError("unavailable", "Egress reached a provider limit.");
  if (report.kind === "unsupported") throw new AppError("unavailable", "Unsupported egress result.");
  if (report.kind === "complete") {
    if (report.objectKey !== row.objectKey) throw new AppError("bad_request", "Unexpected recording object.");
    if (report.durationNs > BigInt(RECORDING_MAX_MS) * NS_PER_MS)
      throw new AppError("unavailable", "Recording duration exceeds the database limit.");
    if (
      report.durationNs <= 0n ||
      report.sizeBytes <= 0n ||
      report.sizeBytes > BigInt(Number.MAX_SAFE_INTEGER)
    )
      throw new AppError("unavailable", "Incomplete recording metadata.");
  }
  await deps.eventBus.publish(
    {
      busEventId: row.id,
      type: "recording.egress_ended",
      v: BUS_EVENT_VERSION,
      t: deps.clock.now().getTime(),
      spaceId: row.spaceId,
      data: {
        recordingId: row.id,
        egressId: report.egressId,
        outcome: report.kind,
        sizeBytes: report.kind === "complete" ? Number(report.sizeBytes) : null,
        durationMs: report.kind === "complete" ? Number(report.durationNs / NS_PER_MS) : null,
      },
    },
    { deduplicate: true },
  );
}
