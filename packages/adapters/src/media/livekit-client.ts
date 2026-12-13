import type {
  MediaClient,
  MediaClientErrorCode,
  MediaClientEvents,
  MediaClientFactory,
  MediaClientResult,
  MediaDeviceKind,
  MediaReceiveVideoQuality,
  MediaRemoteParticipant,
  MediaRoomCredentials,
  MediaScreenShareMode,
  MediaScreenShareResult,
  MediaScreenSurface,
  MediaSendQuality,
  MediaSubscription,
  MediaVideoTarget,
} from "@xom/core/ports/media-client";
import {
  ConnectionQuality,
  DisconnectReason,
  MediaDeviceFailure,
  type RemoteParticipant,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  type ScreenShareCaptureOptions,
  Track,
  type TrackPublishOptions,
  type VideoCaptureOptions,
  VideoPresets,
  VideoQuality,
} from "livekit-client";
import { LocalVoiceMeter } from "#src/media/local-voice-meter.ts";

function mountVideo(
  track: { attach(): HTMLMediaElement; detach(element: HTMLMediaElement): unknown } | undefined,
  target: MediaVideoTarget,
  mirrored: boolean,
  objectFit: "cover" | "contain" = "cover",
): () => void {
  if (!track) return () => {};
  const host = target as unknown as HTMLElement;
  const element = track.attach() as HTMLVideoElement;
  element.muted = true;
  element.playsInline = true;
  element.style.width = "100%";
  element.style.height = "100%";
  element.style.objectFit = objectFit;
  if (mirrored) element.style.transform = "scaleX(-1)";
  host.appendChild(element);
  return () => {
    track.detach(element);
    element.remove();
  };
}

const DEVICE_KIND = {
  microphone: "audioinput",
  camera: "videoinput",
  speaker: "audiooutput",
} as const satisfies Record<MediaDeviceKind, string>;

function errorCodeOf(error: unknown): MediaClientErrorCode {
  switch (MediaDeviceFailure.getFailure(error)) {
    case MediaDeviceFailure.PermissionDenied:
      return "permission_denied";
    case MediaDeviceFailure.NotFound:
      return "device_missing";
    case MediaDeviceFailure.DeviceInUse:
      return "device_in_use";
    default:
      return "connection_failed";
  }
}

export function deviceOfErrorKind(kind: string | undefined): "camera" | "microphone" | null {
  if (kind === "videoinput") return "camera";
  if (kind === "audioinput") return "microphone";
  return null;
}

export function isScreenPickerCancel(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  return (
    name === "NotAllowedError" &&
    typeof message === "string" &&
    /^permission dismissed\.?$/i.test(message.trim())
  );
}

export function cameraPlanOf(quality: MediaSendQuality): {
  capture: VideoCaptureOptions;
  publish: TrackPublishOptions;
} {
  switch (quality) {
    case "saver":
      return {
        capture: { resolution: VideoPresets.h180.resolution },
        publish: { simulcast: false },
      };
    case "standard":
      return {
        capture: { resolution: VideoPresets.h360.resolution },
        publish: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180] },
      };
    default:
      return {
        capture: { resolution: VideoPresets.h720.resolution },
        publish: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
      };
  }
}

export function screenSharePlanOf(mode: MediaScreenShareMode): {
  capture: ScreenShareCaptureOptions;
  publish: TrackPublishOptions;
} {
  if (mode === "video") {
    return {
      capture: {
        resolution: { width: 1920, height: 1080, frameRate: 30 },
        contentHint: "motion",
        selfBrowserSurface: "exclude",
      },
      publish: {
        simulcast: false,
        screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 30 },
      },
    };
  }
  return {
    capture: {
      resolution: { width: 1920, height: 1080, frameRate: 15 },
      contentHint: "detail",
      selfBrowserSurface: "exclude",
    },
    publish: {
      simulcast: false,
      screenShareEncoding: { maxBitrate: 1_500_000, maxFramerate: 15 },
    },
  };
}

function publicationOf(
  participant: RemoteParticipant,
  source: Track.Source,
): RemoteTrackPublication | undefined {
  return participant.getTrackPublication(source);
}

export class LiveKitMediaClient implements MediaClient {
  private readonly room = new Room({ adaptiveStream: true, dynacast: true });
  private readonly subscriptions = new Map<string, MediaSubscription>();
  private sendQuality: MediaSendQuality = "auto";
  private cameraWanted = false;
  private cameraQueue: Promise<void> = Promise.resolve();
  private receiveVideoQuality: MediaReceiveVideoQuality = "auto";
  private readonly voice: LocalVoiceMeter;

  constructor(private readonly events: MediaClientEvents) {
    const changed = () => this.events.onParticipantsChanged(this.participants());
    this.voice = new LocalVoiceMeter(changed);
    this.room
      .on(RoomEvent.ParticipantConnected, (participant) => {
        this.applySubscription(participant);
        changed();
      })
      .on(RoomEvent.ParticipantDisconnected, changed)
      .on(RoomEvent.TrackPublished, (_publication, participant) => {
        this.applySubscription(participant);
        changed();
      })
      .on(RoomEvent.TrackUnpublished, changed)
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) document.body.appendChild(track.attach());
        changed();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) for (const element of track.detach()) element.remove();
        changed();
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => this.resumeAudioOnGesture())
      .on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
        if (participant !== this.room.localParticipant) return;
        if (quality === ConnectionQuality.Unknown) return;
        const poor = quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost;
        this.events.onNetworkChanged(poor ? "poor" : "good");
      })
      .on(RoomEvent.TrackMuted, changed)
      .on(RoomEvent.TrackUnmuted, changed)
      .on(RoomEvent.ActiveSpeakersChanged, changed)
      .on(RoomEvent.LocalTrackPublished, (publication) => {
        const track = publication.track?.mediaStreamTrack;
        if (publication.source === Track.Source.Microphone && track) this.voice.start(track);
      })
      .on(RoomEvent.LocalTrackUnpublished, (publication) => {
        if (publication.source === Track.Source.Microphone) this.voice.stop();
        if (publication.source === Track.Source.ScreenShare) {
          this.events.onScreenShareEnded?.();
        }
      })
      .on(RoomEvent.Disconnected, (reason) => {
        const detail = reason === undefined ? undefined : (DisconnectReason[reason] ?? String(reason));
        this.events.onDisconnected(
          reason === DisconnectReason.PARTICIPANT_REMOVED ? "removed" : "dropped",
          detail,
        );
      })
      .on(RoomEvent.MediaDevicesError, (error: Error, kind?: string) => {
        const device = deviceOfErrorKind(kind);
        if (device) this.events.onDeviceError(device, errorCodeOf(error));
      });
  }

  private resumeAudioOnGesture(): void {
    if (this.room.canPlaybackAudio) return;
    document.addEventListener("pointerdown", this.resumeAudio, { once: true });
    document.addEventListener("keydown", this.resumeAudio, { once: true });
  }

  private readonly resumeAudio = (): void => {
    void this.room.startAudio().catch(() => {});
  };

  async connect(credentials: MediaRoomCredentials): Promise<MediaClientResult> {
    try {
      await this.room.connect(credentials.url, credentials.token, { autoSubscribe: false });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: "connection_failed",
        ...(error instanceof Error && error.message ? { detail: error.message } : {}),
      };
    }
  }

  async disconnect(): Promise<void> {
    document.removeEventListener("pointerdown", this.resumeAudio);
    document.removeEventListener("keydown", this.resumeAudio);
    this.voice.stop();
    await this.room.disconnect();
    this.subscriptions.clear();
  }

  async setMicEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal(() => this.room.localParticipant.setMicrophoneEnabled(enabled));
  }

  async setCameraEnabled(enabled: boolean): Promise<MediaClientResult> {
    this.cameraWanted = enabled;
    return this.enqueueCamera(() => this.publishCamera(enabled));
  }

  async setScreenShareEnabled(
    enabled: boolean,
    mode: MediaScreenShareMode = "text",
  ): Promise<MediaScreenShareResult> {
    if (!enabled) return this.setLocal(() => this.room.localParticipant.setScreenShareEnabled(false));
    const plan = screenSharePlanOf(mode);
    try {
      await this.room.localParticipant.setScreenShareEnabled(true, plan.capture, plan.publish);
      return { ok: true };
    } catch (error) {
      if (isScreenPickerCancel(error)) return { ok: false, error: "cancelled" };
      return { ok: false, error: errorCodeOf(error) };
    }
  }

  private enqueueCamera(run: () => Promise<unknown>): Promise<MediaClientResult> {
    const result = this.cameraQueue.then(() => this.setLocal(run));
    this.cameraQueue = result.then(() => {});
    return result;
  }

  private publishCamera(enabled: boolean): Promise<unknown> {
    const plan = cameraPlanOf(this.sendQuality);
    return this.room.localParticipant.setCameraEnabled(enabled, plan.capture, plan.publish);
  }

  async setSendQuality(quality: MediaSendQuality): Promise<MediaClientResult> {
    if (quality === this.sendQuality) return { ok: true };
    this.sendQuality = quality;
    return this.enqueueCamera(async () => {
      if (!this.room.localParticipant.isCameraEnabled) return;
      await this.publishCamera(false);
      if (this.cameraWanted) await this.publishCamera(true);
    });
  }

  setReceiveVideoQuality(quality: MediaReceiveVideoQuality): void {
    if (quality === this.receiveVideoQuality) return;
    this.receiveVideoQuality = quality;
    for (const p of this.room.remoteParticipants.values()) this.applySubscription(p, true);
  }

  async setDevice(kind: MediaDeviceKind, deviceId: string | null): Promise<MediaClientResult> {
    if (deviceId === null) return { ok: true };
    try {
      await this.room.switchActiveDevice(DEVICE_KIND[kind], deviceId);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorCodeOf(error) };
    }
  }

  localSpeaking(): boolean {
    return this.voice.speaking;
  }

  localScreenSurface(): MediaScreenSurface | null {
    const track = this.room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.videoTrack;
    const surface = track?.mediaStreamTrack.getSettings().displaySurface;
    return surface === "browser" || surface === "window" || surface === "monitor" ? surface : null;
  }

  participants(): readonly MediaRemoteParticipant[] {
    return [...this.room.remoteParticipants.values()].map((p) => {
      const mic = publicationOf(p, Track.Source.Microphone);
      const cam = publicationOf(p, Track.Source.Camera);
      const screen = publicationOf(p, Track.Source.ScreenShare);
      return {
        userId: p.identity,
        name: p.name || p.identity,
        speaking: p.isSpeaking,
        micOn: !!mic && !mic.isMuted,
        cameraOn: !!cam && !cam.isMuted,
        audioSubscribed: !!mic?.isSubscribed,
        videoSubscribed: !!cam?.isSubscribed,
        screenShareOn: !!screen && !screen.isMuted,
        screenShareSubscribed: !!screen?.isSubscribed,
      };
    });
  }

  setSubscription(userId: string, subscription: MediaSubscription): void {
    this.subscriptions.set(userId, { ...subscription });
    const p = this.room.remoteParticipants.get(userId);
    if (p) this.applySubscription(p);
  }

  private applySubscription(participant: RemoteParticipant, resetQuality = false): void {
    const wanted = this.subscriptions.get(participant.identity) ?? { audio: false, video: false };
    publicationOf(participant, Track.Source.Microphone)?.setSubscribed(wanted.audio);
    const camera = publicationOf(participant, Track.Source.Camera);
    camera?.setSubscribed(wanted.video);
    if (wanted.video && (this.receiveVideoQuality === "low" || resetQuality)) {
      camera?.setVideoQuality(this.receiveVideoQuality === "low" ? VideoQuality.LOW : VideoQuality.HIGH);
    }
    const screen = publicationOf(participant, Track.Source.ScreenShare);
    screen?.setSubscribed(wanted.screenShare ?? wanted.video);
  }

  setParticipantVolume(userId: string, volume: number): void {
    this.room.remoteParticipants.get(userId)?.setVolume(volume);
  }

  attachVideo(userId: string, target: MediaVideoTarget): () => void {
    const participant = this.room.remoteParticipants.get(userId);
    const track = participant ? publicationOf(participant, Track.Source.Camera)?.videoTrack : undefined;
    return mountVideo(track, target, false);
  }

  attachScreenShare(userId: string, target: MediaVideoTarget): () => void {
    const local = this.room.localParticipant;
    const track =
      userId === local.identity
        ? local.getTrackPublication(Track.Source.ScreenShare)?.videoTrack
        : (() => {
            const participant = this.room.remoteParticipants.get(userId);
            return participant ? publicationOf(participant, Track.Source.ScreenShare)?.videoTrack : undefined;
          })();
    return mountVideo(track, target, false, "contain");
  }

  private async setLocal(run: () => Promise<unknown>): Promise<MediaClientResult> {
    try {
      await run();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorCodeOf(error) };
    }
  }
}

export const createLiveKitMediaClient: MediaClientFactory = (events) => new LiveKitMediaClient(events);
