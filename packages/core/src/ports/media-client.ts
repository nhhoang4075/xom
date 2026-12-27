import type { BACKGROUND_BLUR_LEVELS, SCREEN_SHARE_MODES, VIDEO_SEND_QUALITIES } from "@xom/protocol/enums";

export type MediaClientErrorCode =
  | "permission_denied"
  | "device_missing"
  | "device_in_use"
  | "connection_failed";

export type MediaDeviceKind = "microphone" | "camera" | "speaker";

export type MediaScreenShareMode = (typeof SCREEN_SHARE_MODES)[number];

export type MediaScreenSurface = "browser" | "window" | "monitor";

export type MediaClientResult = { ok: true } | { ok: false; error: MediaClientErrorCode; detail?: string };

export type MediaScreenShareResult = MediaClientResult | { ok: false; error: "cancelled" };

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
  screenShareOn?: boolean;
  screenShareSubscribed?: boolean;
}

export interface MediaVideoTarget {
  style: { backgroundColor: string };
  textContent: string | null;
}

export interface MediaSubscription {
  audio: boolean;
  video: boolean;
  screenShare?: boolean;
}

export type MediaSendQuality = (typeof VIDEO_SEND_QUALITIES)[number];

export type MediaReceiveVideoQuality = "auto" | "low";

export type MediaNetworkQuality = "good" | "poor" | "unknown";

export type CameraBackground =
  | { kind: "blur"; level: Exclude<(typeof BACKGROUND_BLUR_LEVELS)[number], "off"> }
  | { kind: "image"; url: string };

export type CameraBackgroundStop = "too_slow" | "unsupported" | "load_failed";

export interface MediaCameraStream {
  readonly id: string;
  readonly active: boolean;
}

export type MediaDisconnectCause = "removed" | "dropped";

export interface MediaClientEvents {
  onParticipantsChanged(participants: readonly MediaRemoteParticipant[]): void;
  onDisconnected(cause: MediaDisconnectCause, detail?: string): void;
  onNetworkChanged(quality: MediaNetworkQuality): void;
  onDeviceError(kind: MediaDeviceKind, error: MediaClientErrorCode): void;
  onScreenShareEnded?(): void;
  onCameraBackgroundStopped?(reason: CameraBackgroundStop): void;
}

export interface MediaClient {
  connect(credentials: MediaRoomCredentials): Promise<MediaClientResult>;
  disconnect(): Promise<void>;
  setMicEnabled(enabled: boolean): Promise<MediaClientResult>;
  setCameraEnabled(enabled: boolean): Promise<MediaClientResult>;
  setScreenShareEnabled(enabled: boolean, mode?: MediaScreenShareMode): Promise<MediaScreenShareResult>;
  setSendQuality(quality: MediaSendQuality): Promise<MediaClientResult>;
  setCameraBackground(background: CameraBackground | null): Promise<MediaClientResult>;
  localCameraStream(): MediaCameraStream | null;
  setReceiveVideoQuality(quality: MediaReceiveVideoQuality): void;
  setDevice(kind: MediaDeviceKind, deviceId: string | null): Promise<MediaClientResult>;
  participants(): readonly MediaRemoteParticipant[];
  localSpeaking(): boolean;
  localScreenSurface(): MediaScreenSurface | null;
  setSubscription(userId: string, subscription: MediaSubscription): void;
  setParticipantVolume(userId: string, volume: number): void;
  attachVideo(userId: string, target: MediaVideoTarget): () => void;
  attachScreenShare(userId: string, target: MediaVideoTarget): () => void;
}

export type MediaClientFactory = (events: MediaClientEvents) => MediaClient;
