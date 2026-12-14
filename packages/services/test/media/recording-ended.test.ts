import { expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { recordings } from "@xom/db/schema";
import type { BusEvent } from "@xom/protocol/bus";
import { publishRecordingEnded } from "#src/media/recording-ended.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError } from "#src/shared/errors.ts";

const recordingId = "0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70";
const spaceId = "0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f";
const zoneId = "0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e71";
const egressId = "EG_limit";
const objectKey = `spaces/${spaceId}/recordings/${recordingId}.mp4`;
const recording = {
  id: recordingId,
  spaceId,
  zoneId,
  egressId,
  objectKey,
  status: "recording",
  deletedAt: null,
} as unknown as typeof recordings.$inferSelect;

function fixture() {
  const events: BusEvent[] = [];
  const eventBus: EventBus = {
    publish: async (event) => {
      events.push(event);
    },
    subscribe: async () => ({ stop: async () => {} }),
  };
  const db = {
    select: () => ({
      from: () => ({
        where: async () => [recording],
      }),
    }),
  } as unknown as Deps["db"];
  const deps: Pick<Deps, "db" | "clock" | "eventBus"> = {
    db,
    clock: { now: () => new Date(0) },
    eventBus,
  };
  return { deps, events };
}

test("publishes a playable provider-limited recording with its size and duration", async () => {
  const { deps, events } = fixture();

  await publishRecordingEnded(deps, {
    egressId,
    roomName: `zone-${zoneId}`,
    kind: "limit_reached",
    objectKey,
    sizeBytes: 1n,
    durationNs: 7200000000000n,
  });

  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    busEventId: recordingId,
    type: "recording.egress_ended",
    t: 0,
    spaceId,
    data: {
      recordingId,
      egressId,
      outcome: "limit_reached",
      sizeBytes: 1,
      durationMs: 7200000,
    },
  });
});

test("keeps provider-limited recording metadata validation", async () => {
  const invalidReports = [
    {
      report: {
        egressId,
        roomName: `zone-${zoneId}`,
        kind: "limit_reached" as const,
        objectKey: `${objectKey}.other`,
        sizeBytes: 1n,
        durationNs: 7200000000000n,
      },
      code: "bad_request" as const,
    },
    {
      report: {
        egressId,
        roomName: `zone-${zoneId}`,
        kind: "limit_reached" as const,
        objectKey,
        sizeBytes: 1n,
        durationNs: 7200001000000n,
      },
      code: "unavailable" as const,
    },
    {
      report: {
        egressId,
        roomName: `zone-${zoneId}`,
        kind: "limit_reached" as const,
        objectKey,
        sizeBytes: 0n,
        durationNs: 7200000000000n,
      },
      code: "unavailable" as const,
    },
    {
      report: {
        egressId,
        roomName: `zone-${zoneId}`,
        kind: "limit_reached" as const,
        objectKey,
        sizeBytes: 1n,
        durationNs: 0n,
      },
      code: "unavailable" as const,
    },
    {
      report: {
        egressId,
        roomName: `zone-${zoneId}`,
        kind: "limit_reached" as const,
        objectKey,
        sizeBytes: BigInt(Number.MAX_SAFE_INTEGER) + 1n,
        durationNs: 7200000000000n,
      },
      code: "unavailable" as const,
    },
  ];

  for (const { report, code } of invalidReports) {
    const { deps, events } = fixture();
    const error = await publishRecordingEnded(deps, report).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect(events).toHaveLength(0);
  }
});
