import type { ObjectStore } from "@xom/core/ports/object-store";
import type { Recorder, StartedRecording, ZoneRecordingRequest } from "@xom/core/ports/recorder";
import { randomIds } from "#src/ids/id-generator.ts";
import { assertZoneRecording } from "./request.ts";

export class FakeRecorder implements Recorder {
  private readonly active = new Map<string, string>();

  constructor(private readonly store: Required<Pick<ObjectStore, "put">>) {}

  async startZoneRecording(request: ZoneRecordingRequest): Promise<StartedRecording> {
    assertZoneRecording(request);
    const egressId = randomIds.uuid();
    this.active.set(egressId, request.objectKey);
    return { egressId };
  }

  async stop(egressId: string): Promise<void> {
    const key = this.active.get(egressId);
    if (!key) throw new Error("Unknown recording egress");
    await this.store.put(key, new Uint8Array(), { contentType: "video/mp4" });
    this.active.delete(egressId);
  }
}
