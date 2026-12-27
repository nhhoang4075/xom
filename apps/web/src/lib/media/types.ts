import type {
  CameraBackgroundStop,
  MediaCameraStream,
  MediaClientErrorCode,
  MediaClientFactory,
  MediaNetworkQuality,
  MediaScreenSurface,
  MediaVideoTarget,
} from "@xom/core/ports/media-client";
import type { DeviceSettings } from "@xom/protocol";

export type MediaRoomKind = "space" | "zone";

export type MediaRoomStatus = "idle" | "connecting" | "connected" | "failed";

export type MediaErrorKind = "microphone" | "camera" | "speaker" | "screen" | "room";

export interface MediaErrorView {
  kind: MediaErrorKind;
  code: MediaClientErrorCode;
  room: MediaRoomKind | null;
  detail?: string;
}

export interface MediaParticipantView {
  userId: string;
  displayName: string;
  handle: string | null;
  speaking: boolean;
  micOn: boolean;
  cameraOn: boolean;
  videoActive: boolean;
  screenShareOn: boolean;
  screenShareActive: boolean;
  volume: number;
  distanceTiles: number | null;
  attachVideo: (target: MediaVideoTarget) => () => void;
  attachScreenShare: (target: MediaVideoTarget) => () => void;
}

export interface MediaSnapshot {
  rooms: Record<MediaRoomKind, MediaRoomStatus>;
  activeRoom: MediaRoomKind | null;
  standby: boolean;
  canPublish: boolean;
  canShareScreen: boolean;
  localMic: boolean;
  localSpeaking: boolean;
  localCamera: boolean;
  localCameraStream: MediaCameraStream | null;
  localScreenShare: boolean;
  localScreenSurface: MediaScreenSurface | null;
  participants: readonly MediaParticipantView[];
  network: MediaNetworkQuality;
  errors: readonly MediaErrorView[];
}

export interface MediaAvatarPlace {
  zoneId: string | null;
  publishing: boolean;
  x: number;
  y: number;
}

export interface MediaWorldSource {
  selfZoneId(): string | null;
  selfPosition(): { x: number; y: number } | null;
  positionOf(userId: string): { x: number; y: number } | null;
  displayOf(userId: string): { displayName: string; handle: string } | null;
  otherAvatars(): readonly MediaAvatarPlace[];
  zoneRecording(zoneId: string): boolean;
}

export interface MediaSettingsSource {
  get(): DeviceSettings;
  subscribe(listener: () => void): () => void;
}

export interface MediaSessionDeps {
  world: MediaWorldSource;
  settings: MediaSettingsSource;
  loadFactory: (url: string) => Promise<MediaClientFactory>;
  sendRenew: (mediaRoom: string) => boolean;
  sendPublishing: (publishing: boolean) => boolean;
  onCameraBackgroundStopped?: (reason: CameraBackgroundStop) => void;
  isPageVisible?: () => boolean;
  now: () => number;
}
