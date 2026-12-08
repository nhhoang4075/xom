import type {
  MediaClient,
  MediaClientErrorCode,
  MediaClientEvents,
  MediaClientFactory,
  MediaClientResult,
  MediaDeviceKind,
  MediaDisconnectCause,
  MediaRemoteParticipant,
  MediaRoomCredentials,
  MediaSubscription,
  MediaVideoTarget,
} from "@xom/core/ports/media-client";

export interface FakeRemoteInput {
  userId: string;
  name: string;
  speaking?: boolean;
  micOn?: boolean;
  cameraOn?: boolean;
}

export interface FakeMediaClientOptions {
  connectError?: MediaClientErrorCode;
  deviceErrors?: Partial<Record<"microphone" | "camera", MediaClientErrorCode>>;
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
  disconnectCount = 0;
  micOn = false;
  cameraOn = false;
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
    if (this.options.connectError) return { ok: false, error: this.options.connectError };
    this.connected = credentials;
    return { ok: true };
  }

  async disconnect(): Promise<void> {
    this.disconnectCount += 1;
    this.connected = null;
    this.micOn = false;
    this.cameraOn = false;
    this.subscriptions.clear();
    this.remotes.clear();
  }

  async setMicEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal("microphone", enabled);
  }

  async setCameraEnabled(enabled: boolean): Promise<MediaClientResult> {
    return this.setLocal("camera", enabled);
  }

  async setDevice(kind: MediaDeviceKind, deviceId: string | null): Promise<MediaClientResult> {
    this.deviceChoices.set(kind, deviceId);
    return { ok: true };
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

  attachLocalVideo(target: MediaVideoTarget): () => void {
    target.style.backgroundColor = colourOf("local");
    const host = target as unknown as HTMLElement;
    const devices = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    if (!devices?.getUserMedia || typeof document === "undefined") return () => {};
    let stopped = false;
    let stream: MediaStream | null = null;
    let element: HTMLVideoElement | null = null;
    devices
      .getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } } })
      .then((opened) => {
        if (stopped) {
          for (const track of opened.getTracks()) track.stop();
          return;
        }
        stream = opened;
        element = document.createElement("video");
        element.srcObject = opened;
        element.muted = true;
        element.playsInline = true;
        element.autoplay = true;
        element.style.cssText = "width:100%;height:100%;object-fit:cover;transform:scaleX(-1)";
        host.appendChild(element);
      })
      .catch(() => {});
    return () => {
      stopped = true;
      for (const track of stream?.getTracks() ?? []) track.stop();
      element?.remove();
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

  simulateDisconnect(cause: MediaDisconnectCause = "dropped"): void {
    this.connected = null;
    this.events.onDisconnected(cause);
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
