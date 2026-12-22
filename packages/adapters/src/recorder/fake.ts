import type { ObjectStore } from "@xom/core/ports/object-store";
import type {
  EgressReport,
  Recorder,
  StartedRecording,
  ZoneRecordingRequest,
} from "@xom/core/ports/recorder";
import { randomIds } from "#src/ids/id-generator.ts";
import { assertZoneRecording } from "./request.ts";

const FAKE_DURATION_NS = 1_000_000_000n;

export class FakeRecorder implements Recorder {
  private readonly active = new Map<string, ZoneRecordingRequest>();
  private readonly finished = new Map<string, ZoneRecordingRequest>();

  constructor(private readonly store: Required<Pick<ObjectStore, "put">>) {}

  async startZoneRecording(request: ZoneRecordingRequest): Promise<StartedRecording> {
    assertZoneRecording(request);
    const egressId = randomIds.uuid();
    this.active.set(egressId, request);
    return { egressId };
  }

  async stop(egressId: string): Promise<void> {
    const request = this.active.get(egressId);
    if (!request) throw new Error("Unknown recording egress");
    await this.store.put(request.objectKey, new Uint8Array(), { contentType: "video/mp4" });
    this.active.delete(egressId);
    this.finished.set(egressId, request);
  }

  async getEgressStatus(egressId: string): Promise<EgressReport> {
    const live = this.active.get(egressId);
    if (live) return { egressId, roomName: live.mediaRoom, kind: "active" };
    const done = this.finished.get(egressId);
    if (!done) return { egressId, roomName: "", kind: "unsupported" };
    return {
      egressId,
      roomName: done.mediaRoom,
      kind: "complete",
      objectKey: done.objectKey,
      sizeBytes: 1n,
      durationNs: FAKE_DURATION_NS,
    };
  }
}
