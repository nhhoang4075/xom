import type { EgressReport } from "@xom/core/ports/recorder";
import { type EgressInfo, EgressStatus } from "livekit-server-sdk";

const ACTIVE = new Set([
  EgressStatus.EGRESS_STARTING,
  EgressStatus.EGRESS_ACTIVE,
  EgressStatus.EGRESS_ENDING,
]);

export function egressReport(info: EgressInfo): EgressReport {
  const { egressId, roomName, status } = info;
  const listed = info.fileResults ?? [];
  const fileResults = listed.length === 0 && info.result?.case === "file" ? [info.result.value] : listed;
  const file = fileResults[0];
  const source = { egressId, roomName };
  if (ACTIVE.has(status)) return { ...source, kind: "active" };
  if (status === EgressStatus.EGRESS_LIMIT_REACHED) {
    if (fileResults.length !== 1 || !file || file.size <= 0n || file.duration <= 0n)
      return { ...source, kind: "failed" };
    return {
      ...source,
      kind: "limit_reached",
      objectKey: file.filename,
      sizeBytes: file.size,
      durationNs: file.duration,
    };
  }
  if (status === EgressStatus.EGRESS_FAILED) return { ...source, kind: "failed" };
  if (status !== EgressStatus.EGRESS_COMPLETE || !file || fileResults.length !== 1)
    return { ...source, kind: "unsupported" };
  if (file.size <= 0n || file.duration <= 0n) return { ...source, kind: "failed" };
  return {
    ...source,
    kind: "complete",
    objectKey: file.filename,
    sizeBytes: file.size,
    durationNs: file.duration,
  };
}
