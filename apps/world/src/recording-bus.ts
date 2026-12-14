import type { EventBus } from "@xom/core/ports/event-bus";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import type { RECORDING_END_REASONS } from "@xom/protocol/enums";
import { type BusRetryOptions, publishWithRetry } from "./bus-publish.ts";
import type { Logger } from "./logger.ts";

export type RecordingBusEventType = "recording.started" | "recording.stopped";

export function recordingBusEventId(type: RecordingBusEventType, recordingId: string): string {
  const bytes = new Uint8Array(new Bun.CryptoHasher("sha256").update(`${type}:${recordingId}`).digest());
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes.subarray(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export interface RecordingBusPublisher {
  started(e: {
    spaceId: string;
    recordingId: string;
    zoneId: string;
    spaceItemId: string;
    startedBy: string;
    t: number;
  }): Promise<boolean>;
  stopped(e: {
    spaceId: string;
    recordingId: string;
    zoneId: string;
    reason: (typeof RECORDING_END_REASONS)[number];
    byUserId: string | null;
    t: number;
  }): Promise<boolean>;
}

export function createRecordingBusPublisher(
  bus: EventBus | undefined,
  log: Logger,
  retry: BusRetryOptions,
): RecordingBusPublisher {
  return {
    async started(e) {
      if (!bus) return true;
      return publishWithRetry(
        bus,
        {
          busEventId: recordingBusEventId("recording.started", e.recordingId),
          type: "recording.started",
          v: BUS_EVENT_VERSION,
          t: e.t,
          spaceId: e.spaceId,
          data: {
            recordingId: e.recordingId,
            zoneId: e.zoneId,
            spaceItemId: e.spaceItemId,
            startedBy: e.startedBy,
          },
        },
        log,
        retry,
      );
    },
    async stopped(e) {
      if (!bus) return true;
      return publishWithRetry(
        bus,
        {
          busEventId: recordingBusEventId("recording.stopped", e.recordingId),
          type: "recording.stopped",
          v: BUS_EVENT_VERSION,
          t: e.t,
          spaceId: e.spaceId,
          data: {
            recordingId: e.recordingId,
            zoneId: e.zoneId,
            reason: e.reason,
            byUserId: e.byUserId,
          },
        },
        log,
        retry,
      );
    },
  };
}
