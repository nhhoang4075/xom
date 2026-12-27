import type {
  CameraBackground,
  CameraBackgroundStop,
  MediaCameraStream,
  MediaClient,
  MediaClientErrorCode,
  MediaClientEvents,
  MediaClientFactory,
  MediaClientResult,
  MediaDeviceKind,
  MediaDisconnectCause,
  MediaNetworkQuality,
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

export interface FakeRemoteInput {
  userId: string;
  name: string;
  speaking?: boolean;
  micOn?: boolean;
  cameraOn?: boolean;
  screenShareOn?: boolean;
}

export interface FakeMediaClientOptions {
  connectError?: MediaClientErrorCode;
  connectDetail?: string;
  deviceErrors?: Partial<Record<"microphone" | "camera", MediaClientErrorCode>> & {
    screen?: MediaClientErrorCode | "cancelled";
  };
}

export function colourOf(userId: string): string {
  let h = 0;
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h}, 60%, 70%)`;
}

export class FakeMediaClient implements MediaClient {
  connected: MediaRoomCredentials | null = null;
  readonly connectCalls: MediaRoomCredentials[] = [];
  readonly deviceChoices = new Map<MediaDeviceKind, string | null>();
  readonly subscriptions = new Map<string, MediaSubscription>();
  readonly volumes = new Map<string, number>();
  readonly attached = new Map<string, MediaVideoTarget>();
  readonly attachedScreens = new Map<string, MediaVideoTarget>();
  readonly sendQualities: MediaSendQuality[] = [];
  readonly screenShareCalls: { enabled: boolean; mode: MediaScreenShareMode }[] = [];
  readonly cameraBackgrounds: (CameraBackground | null)[] = [];
  private cameraStream: MediaCameraStream | null = null;
  receiveVideoQuality: MediaReceiveVideoQuality = "auto";
  disconnectCount = 0;
  micOn = false;
  cameraOn = false;
  private selfSpeaking = false;
  private screenSurface: MediaScreenSurface | null = null;
  screenShareOn = false;
  screenShareMode: MediaScreenShareMode = "text";
  options: FakeMediaClientOptions;
  private readonly remotes = new Map<string, FakeRemoteInput>();

  constructor(
    private readonly events: MediaClientEvents,
    options: FakeMediaClientOptions = {},
  ) {
    this.options = options;
  }

  async connect(credentials: MediaRoomCredentials): Promise<MediaClientResult> {
    this.connectCalls.push(credentials);
    if (this.options.connectError) {
      return {
        ok: false,
        error: this.options.connectError,
        ...(this.options.connectDetail ? { detail: this.options.connectDetail } : {}),
      };
    }
    this.connected = credentials;
    return { ok: true };
  }

  async disconnect(): Promise<void> {
    this.disconnectCount += 1;
    this.connected = null;
    this.micOn = false;
    this.cameraOn = false;
    this.screenShareOn = false;
    this.subscriptions.clear();
    this.remotes.clear();
  }

  async setMicEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal("microphone", enabled);
  }

  async setCameraEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal("camera", enabled);
  }

  async setScreenShareEnabled(
    enabled: boolean,
    mode: MediaScreenShareMode = "text",
  ): Promise<MediaScreenShareResult> {
    this.screenShareCalls.push({ enabled, mode });
    if (enabled && this.options.deviceErrors?.screen) {
      return { ok: false, error: this.options.deviceErrors.screen };
    }
    this.screenShareOn = enabled;
    if (enabled) this.screenShareMode = mode;
    return { ok: true };
  }

  stopLocalScreenShare(): void {
    this.screenShareOn = false;
    this.events.onScreenShareEnded?.();
  }

  async setSendQuality(quality: MediaSendQuality): Promise<MediaClientResult> {
    this.sendQualities.push(quality);
    return { ok: true };
  }

  async setCameraBackground(background: CameraBackground | null): Promise<MediaClientResult> {
    this.cameraBackgrounds.push(background);
    return { ok: true };
  }

  stopCameraBackground(reason: CameraBackgroundStop): void {
    this.events.onCameraBackgroundStopped?.(reason);
  }

  setLocalCameraStream(stream: MediaCameraStream | null): void {
    this.cameraStream = stream;
  }

  localCameraStream(): MediaCameraStream | null {
    return this.cameraStream;
  }

  setReceiveVideoQuality(quality: MediaReceiveVideoQuality): void {
    this.receiveVideoQuality = quality;
  }

  async setDevice(kind: MediaDeviceKind, deviceId: string | null): Promise<MediaClientResult> {
    this.deviceChoices.set(kind, deviceId);
    return { ok: true };
  }

  setLocalSpeaking(speaking: boolean): void {
    this.selfSpeaking = speaking;
    this.events.onParticipantsChanged(this.participants());
  }

  localSpeaking(): boolean {
    return this.selfSpeaking;
  }

  setLocalScreenSurface(surface: MediaScreenSurface | null): void {
    this.screenSurface = surface;
  }

  localScreenSurface(): MediaScreenSurface | null {
    return this.screenSurface;
  }

  participants(): readonly MediaRemoteParticipant[] {
    return [...this.remotes.values()].map((r) => {
      const sub = this.subscriptions.get(r.userId);
      return {
        userId: r.userId,
        name: r.name,
        speaking: r.speaking ?? false,
        micOn: r.micOn ?? false,
        cameraOn: r.cameraOn ?? false,
        audioSubscribed: sub?.audio ?? false,
        videoSubscribed: sub?.video ?? false,
        screenShareOn: r.screenShareOn ?? false,
        screenShareSubscribed: sub?.screenShare ?? sub?.video ?? false,
      };
    });
  }

  setSubscription(userId: string, subscription: MediaSubscription): void {
    this.subscriptions.set(userId, { ...subscription });
    this.events.onParticipantsChanged(this.participants());
  }

  setParticipantVolume(userId: string, volume: number): void {
    this.volumes.set(userId, volume);
  }

  attachVideo(userId: string, target: MediaVideoTarget): () => void {
    const remote = this.remotes.get(userId);
    target.style.backgroundColor = colourOf(userId);
    target.textContent = remote?.name ?? userId;
    this.attached.set(userId, target);
    return () => {
      if (this.attached.get(userId) === target) this.attached.delete(userId);
      target.textContent = null;
    };
  }

  attachScreenShare(userId: string, target: MediaVideoTarget): () => void {
    const remote = this.remotes.get(userId);
    target.style.backgroundColor = colourOf(`${userId}:screen`);
    target.textContent = `Màn hình của ${remote?.name ?? userId}`;
    this.attachedScreens.set(userId, target);
    return () => {
      if (this.attachedScreens.get(userId) === target) this.attachedScreens.delete(userId);
      target.textContent = null;
    };
  }

  joinRemote(input: FakeRemoteInput): void {
    this.remotes.set(input.userId, { ...input });
    this.events.onParticipantsChanged(this.participants());
  }

  updateRemote(userId: string, patch: Partial<Omit<FakeRemoteInput, "userId">>): void {
    const current = this.remotes.get(userId);
    if (!current) return;
    this.remotes.set(userId, { ...current, ...patch });
    this.events.onParticipantsChanged(this.participants());
  }

  leaveRemote(userId: string): void {
    this.remotes.delete(userId);
    this.subscriptions.delete(userId);
    this.events.onParticipantsChanged(this.participants());
  }

  setNetwork(quality: MediaNetworkQuality): void {
    this.events.onNetworkChanged(quality);
  }

  simulateDisconnect(cause: MediaDisconnectCause = "dropped", detail?: string): void {
    this.connected = null;
    this.events.onDisconnected(cause, detail);
  }

  private setLocal(kind: "microphone" | "camera", enabled: boolean): MediaClientResult {
    const error = this.options.deviceErrors?.[kind];
    if (enabled && error) {
      this.events.onDeviceError(kind, error);
      return { ok: false, error };
    }
    if (kind === "microphone") this.micOn = enabled;
    else this.cameraOn = enabled;
    return { ok: true };
  }
}

export function createFakeMediaClientFactory(options: FakeMediaClientOptions = {}): {
  factory: MediaClientFactory;
  clients: FakeMediaClient[];
} {
  const clients: FakeMediaClient[] = [];
  const factory: MediaClientFactory = (events) => {
    const client = new FakeMediaClient(events, { ...options });
    clients.push(client);
    return client;
  };
  return { factory, clients };
}
