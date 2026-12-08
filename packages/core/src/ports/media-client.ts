export type MediaClientErrorCode =
  | "permission_denied"
  | "device_missing"
  | "device_in_use"
  | "connection_failed";

export type MediaDeviceKind = "microphone" | "camera" | "speaker";

export type MediaClientResult = { ok: true } | { ok: false; error: MediaClientErrorCode };

export interface MediaRoomCredentials {
  url: string;
  token: string;
}

export interface MediaRemoteParticipant {
  userId: string;
  name: string;
  speaking: boolean;
  micOn: boolean;
  cameraOn: boolean;
  audioSubscribed: boolean;
  videoSubscribed: boolean;
}

export interface MediaVideoTarget {
  style: { backgroundColor: string };
  textContent: string | null;
}

export interface MediaSubscription {
  audio: boolean;
  video: boolean;
}

export type MediaDisconnectCause = "removed" | "dropped";

export interface MediaClientEvents {
  onParticipantsChanged(participants: readonly MediaRemoteParticipant[]): void;
  onDisconnected(cause: MediaDisconnectCause): void;
  onDeviceError(kind: MediaDeviceKind, error: MediaClientErrorCode): void;
}

export interface MediaClient {
  connect(credentials: MediaRoomCredentials): Promise<MediaClientResult>;
  disconnect(): Promise<void>;
  setMicEnabled(enabled: boolean): Promise<MediaClientResult>;
  setCameraEnabled(enabled: boolean): Promise<MediaClientResult>;
  setDevice(kind: MediaDeviceKind, deviceId: string | null): Promise<MediaClientResult>;
  participants(): readonly MediaRemoteParticipant[];
  setSubscription(userId: string, subscription: MediaSubscription): void;
  setParticipantVolume(userId: string, volume: number): void;
  attachVideo(userId: string, target: MediaVideoTarget): () => void;
  attachLocalVideo(target: MediaVideoTarget): () => void;
}

export type MediaClientFactory = (events: MediaClientEvents) => MediaClient;
