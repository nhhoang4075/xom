import type {
  EgressReport,
  Recorder,
  StartedRecording,
  ZoneRecordingRequest,
} from "@xom/core/ports/recorder";
import { EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType, S3Upload } from "livekit-server-sdk";
import type { LiveKitOptions } from "#src/media/livekit.ts";
import { type R2ObjectStoreOptions, r2Endpoint } from "#src/object-store/r2.ts";
import { egressReport } from "./egress-report.ts";
import { assertZoneRecording } from "./request.ts";

export class LiveKitRecorder implements Recorder {
  private readonly client: EgressClient;
  private readonly upload: S3Upload;

  constructor(liveKit: LiveKitOptions, r2: Omit<R2ObjectStoreOptions, "clock" | "client">) {
    const endpoint = r2Endpoint(r2);
    if (new URL(endpoint).protocol !== "https:") throw new Error("Egress requires an HTTPS R2 endpoint");
    this.client = new EgressClient(liveKit.url, liveKit.apiKey, liveKit.apiSecret);
    this.upload = new S3Upload({
      endpoint,
      region: "auto",
      forcePathStyle: true,
      bucket: r2.bucket,
      accessKey: r2.accessKeyId,
      secret: r2.secretAccessKey,
    });
  }

  async startZoneRecording(request: ZoneRecordingRequest): Promise<StartedRecording> {
    assertZoneRecording(request);
    const file = new EncodedFileOutput({
      filepath: request.objectKey,
      fileType: EncodedFileType.MP4,
      disableManifest: true,
      output: { case: "s3", value: this.upload },
    });
    const { egressId, status } = await this.client.startRoomCompositeEgress(request.mediaRoom, { file });
    if (
      !egressId.trim() ||
      (status !== EgressStatus.EGRESS_STARTING && status !== EgressStatus.EGRESS_ACTIVE)
    ) {
      throw new Error("LiveKit did not start the recording");
    }
    return { egressId };
  }

  async stop(egressId: string): Promise<void> {
    await this.client.stopEgress(egressId);
  }

  async getEgressStatus(egressId: string): Promise<EgressReport> {
    const info = (await this.client.listEgress({ egressId })).find((e) => e.egressId === egressId);
    return info ? egressReport(info) : { egressId, roomName: "", kind: "unsupported" };
  }
}
