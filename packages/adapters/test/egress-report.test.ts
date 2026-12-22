import { describe, expect, test } from "bun:test";
import { type EgressInfo, EgressStatus } from "livekit-server-sdk";
import { egressReport } from "#src/recorder/egress-report.ts";

const completeReport = (size: bigint, duration: bigint) =>
  egressReport({
    egressId: "EG_test",
    roomName: "zone-test",
    status: EgressStatus.EGRESS_COMPLETE,
    fileResults: [{ filename: "spaces/test/recordings/test.mp4", size, duration }],
  } as unknown as EgressInfo);

describe("LiveKit egress reports", () => {
  test("a complete file with a non-positive size is failed", () => {
    expect(completeReport(0n, 2_000_000_000n)).toMatchObject({ kind: "failed" });
  });

  test("a complete file with a non-positive duration is failed", () => {
    expect(completeReport(5n, 0n)).toMatchObject({ kind: "failed" });
  });
});
