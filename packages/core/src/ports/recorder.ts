export interface ZoneRecordingRequest {
  mediaRoom: string;
  objectKey: string;
}

export interface StartedRecording {
  egressId: string;
}

export interface Recorder {
  startZoneRecording(request: ZoneRecordingRequest): Promise<StartedRecording>;
  stop(egressId: string): Promise<void>;
}
