import type {
  MediaClient,
  MediaClientErrorCode,
  MediaClientEvents,
  MediaClientFactory,
  MediaClientResult,
  MediaDeviceKind,
  MediaRemoteParticipant,
  MediaRoomCredentials,
  MediaSubscription,
  MediaVideoTarget,
} from "@xom/core/ports/media-client";
import {
  DisconnectReason,
  MediaDeviceFailure,
  type RemoteParticipant,
  type RemoteTrackPublication,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";

function mountVideo(
  track: { attach(): HTMLMediaElement; detach(element: HTMLMediaElement): unknown } | undefined,
  target: MediaVideoTarget,
  mirrored: boolean,
): () => void {
  if (!track) return () => {};
  const host = target as unknown as HTMLElement;
  const element = track.attach() as HTMLVideoElement;
  element.muted = true;
  element.playsInline = true;
  element.style.width = "100%";
  element.style.height = "100%";
  element.style.objectFit = "cover";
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

function publicationOf(
  participant: RemoteParticipant,
  source: Track.Source,
): RemoteTrackPublication | undefined {
  return participant.getTrackPublication(source);
}

export class LiveKitMediaClient implements MediaClient {
  private readonly room = new Room({ adaptiveStream: true, dynacast: true });
  private readonly subscriptions = new Map<string, MediaSubscription>();

  constructor(private readonly events: MediaClientEvents) {
    const changed = () => this.events.onParticipantsChanged(this.participants());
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
      .on(RoomEvent.TrackMuted, changed)
      .on(RoomEvent.TrackUnmuted, changed)
      .on(RoomEvent.ActiveSpeakersChanged, changed)
      .on(RoomEvent.Disconnected, (reason) => {
        this.events.onDisconnected(reason === DisconnectReason.PARTICIPANT_REMOVED ? "removed" : "dropped");
      })
      .on(RoomEvent.MediaDevicesError, (error: Error, kind?: string) => {
        this.events.onDeviceError(kind === "videoinput" ? "camera" : "microphone", errorCodeOf(error));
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
    } catch {
      return { ok: false, error: "connection_failed" };
    }
  }

  async disconnect(): Promise<void> {
    document.removeEventListener("pointerdown", this.resumeAudio);
    document.removeEventListener("keydown", this.resumeAudio);
    await this.room.disconnect();
    this.subscriptions.clear();
  }

  async setMicEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal(() => this.room.localParticipant.setMicrophoneEnabled(enabled));
  }

  async setCameraEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal(() => this.room.localParticipant.setCameraEnabled(enabled));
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

  participants(): readonly MediaRemoteParticipant[] {
    return [...this.room.remoteParticipants.values()].map((p) => {
      const mic = publicationOf(p, Track.Source.Microphone);
      const cam = publicationOf(p, Track.Source.Camera);
      return {
        userId: p.identity,
        name: p.name || p.identity,
        speaking: p.isSpeaking,
        micOn: !!mic && !mic.isMuted,
        cameraOn: !!cam && !cam.isMuted,
        audioSubscribed: !!mic?.isSubscribed,
        videoSubscribed: !!cam?.isSubscribed,
      };
    });
  }

  setSubscription(userId: string, subscription: MediaSubscription): void {
    this.subscriptions.set(userId, { ...subscription });
    const p = this.room.remoteParticipants.get(userId);
    if (p) this.applySubscription(p);
  }

  private applySubscription(participant: RemoteParticipant): void {
    const wanted = this.subscriptions.get(participant.identity) ?? { audio: false, video: false };
    publicationOf(participant, Track.Source.Microphone)?.setSubscribed(wanted.audio);
    publicationOf(participant, Track.Source.Camera)?.setSubscribed(wanted.video);
  }

  setParticipantVolume(userId: string, volume: number): void {
    this.room.remoteParticipants.get(userId)?.setVolume(volume);
  }

  attachVideo(userId: string, target: MediaVideoTarget): () => void {
    const participant = this.room.remoteParticipants.get(userId);
    const track = participant ? publicationOf(participant, Track.Source.Camera)?.videoTrack : undefined;
    return mountVideo(track, target, false);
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
