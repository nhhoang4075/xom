export interface ZoneRecordingRequest {
  mediaRoom: string;
  objectKey: string;
}

export interface StartedRecording {
  egressId: string;
}

interface EgressSource {
  egressId: string;
  roomName: string;
}

export type EgressEndReport = EgressSource &
  (
    | { kind: "complete" | "limit_reached"; objectKey: string; sizeBytes: bigint; durationNs: bigint }
    | { kind: "failed" | "unsupported" }
  );

export type EgressReport = EgressEndReport | (EgressSource & { kind: "active" });

export interface Recorder {
  startZoneRecording(request: ZoneRecordingRequest): Promise<StartedRecording>;
  stop(egressId: string): Promise<void>;
  getEgressStatus(egressId: string): Promise<EgressReport>;
}
