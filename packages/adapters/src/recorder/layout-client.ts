import EgressSdk from "@livekit/egress-sdk";
import { Room, RoomEvent, Track } from "livekit-client";

type EgressSignals = typeof EgressSdk;

function egressSignals(): EgressSignals {
  // The SDK is CommonJS. Some bundlers expose its default object one level deeper.
  const sdk = EgressSdk as EgressSignals & { default?: EgressSignals };
  return typeof sdk.getLiveKitURL === "function" ? sdk : (sdk.default ?? sdk);
}

export interface RecordingVideo {
  attach(element: HTMLVideoElement): unknown;
  detach(element: HTMLVideoElement): unknown;
}

export interface RecordingParticipant {
  userId: string;
  name: string;
  cameraExpected: boolean;
  screenExpected: boolean;
  camera?: RecordingVideo;
  screen?: RecordingVideo;
}

export interface RecordingRoomSnapshot {
  people: RecordingParticipant[];
  loudestFirst: string[];
}

export class RecordingLayoutClient {
  private readonly room = new Room({ adaptiveStream: true });
  private readonly audio = new Map<Track, HTMLMediaElement>();
  private readonly signals = egressSignals();
  private ready = false;
  private started = false;
  private closed = false;

  constructor(
    private readonly audioHost: HTMLElement,
    private readonly changed: (snapshot: RecordingRoomSnapshot) => void,
    private readonly disconnected: () => void,
  ) {
    const update = () => {
      if (!this.closed) this.changed(this.snapshot());
    };
    this.room
      .on(RoomEvent.ParticipantConnected, update)
      .on(RoomEvent.ParticipantDisconnected, update)
      .on(RoomEvent.ActiveSpeakersChanged, update)
      .on(RoomEvent.Reconnected, update)
      .on(RoomEvent.TrackMuted, update)
      .on(RoomEvent.TrackUnmuted, update)
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (!this.closed && track.kind === Track.Kind.Audio && !this.audio.has(track)) {
          const element = track.attach();
          this.audio.set(track, element);
          this.audioHost.appendChild(element);
        }
        update();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        this.detachAudio(track);
        update();
      })
      .on(RoomEvent.Disconnected, () => {
        if (!this.closed && this.ready) this.disconnected();
      });
  }

  private snapshot(): RecordingRoomSnapshot {
    return {
      people: [...this.room.remoteParticipants.values()].map((participant) => {
        const camera = participant.getTrackPublication(Track.Source.Camera);
        const screen = participant.getTrackPublication(Track.Source.ScreenShare);
        return {
          userId: participant.identity,
          name: participant.name || participant.identity,
          cameraExpected: !!camera && !camera.isMuted,
          screenExpected: !!screen && !screen.isMuted,
          camera: camera?.isMuted ? undefined : camera?.videoTrack,
          screen: screen?.isMuted ? undefined : screen?.videoTrack,
        };
      }),
      loudestFirst: this.room.activeSpeakers
        .filter((speaker) => this.room.remoteParticipants.has(speaker.identity))
        .map((speaker) => speaker.identity),
    };
  }

  async connect(): Promise<void> {
    const url = new URL(this.signals.getLiveKitURL());
    const local = process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (!["wss:", "https:"].includes(url.protocol) && !(local && ["ws:", "http:"].includes(url.protocol))) {
      throw new Error("Recording requires a secure LiveKit URL");
    }
    await this.room.connect(url.toString(), this.signals.getAccessToken(), { autoSubscribe: true });
    if (this.closed) {
      await this.room.disconnect();
      return;
    }
    if (!this.room.name.startsWith("zone-")) throw new Error("Recording requires a zone media room");
    await this.room.startAudio();
    if (this.closed) return;
    this.signals.onLayoutChanged(() => {});
    this.signals.setRoom(this.room);
    this.ready = true;
    this.changed(this.snapshot());
  }

  startWhenReady(videosReady: boolean): boolean {
    if (this.started || this.closed) return true;
    if (!this.ready || this.room.state !== "connected" || !videosReady) return false;
    for (const participant of this.room.remoteParticipants.values()) {
      for (const publication of participant.audioTrackPublications.values()) {
        if (publication.isMuted) continue;
        const track = publication.audioTrack;
        const element = track && this.audio.get(track);
        if (!element || element.paused) return false;
      }
    }
    this.started = true;
    this.signals.startRecording();
    return true;
  }

  private detachAudio(track: Track): void {
    const element = this.audio.get(track);
    if (!element) return;
    track.detach(element);
    element.remove();
    this.audio.delete(track);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    for (const track of this.audio.keys()) this.detachAudio(track);
    // EgressHelper.setRoom binds END_RECORDING to the room's disconnect event.
    await this.room.disconnect();
  }
}
