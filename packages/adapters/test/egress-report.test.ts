import { describe, expect, test } from "bun:test";
import { EgressInfo, EgressStatus } from "livekit-server-sdk";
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

describe("LiveKit egress reports with the result in the file field", () => {
  const info = (size: string) =>
    EgressInfo.fromJson({
      egressId: "EG_test",
      roomName: "zone-test",
      status: "EGRESS_COMPLETE",
      file: { filename: "spaces/test/recordings/test.mp4", size, duration: "64102570906" },
    });

  test("a complete file is complete", () => {
    expect(egressReport(info("8992391"))).toEqual({
      egressId: "EG_test",
      roomName: "zone-test",
      kind: "complete",
      objectKey: "spaces/test/recordings/test.mp4",
      sizeBytes: 8_992_391n,
      durationNs: 64_102_570_906n,
    });
  });

  test("an empty file is failed", () => {
    expect(egressReport(info("0"))).toMatchObject({ kind: "failed" });
  });

  test("a failed egress that still carries a file is failed", () => {
    const failed = EgressInfo.fromJson({
      egressId: "EG_test",
      roomName: "zone-test",
      status: "EGRESS_FAILED",
      file: { filename: "spaces/test/recordings/test.mp4" },
    });
    expect(egressReport(failed)).toMatchObject({ kind: "failed" });
  });
});
