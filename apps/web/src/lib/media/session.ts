import type {
  MediaClient,
  MediaClientErrorCode,
  MediaClientEvents,
  MediaDeviceKind,
  MediaDisconnectCause,
  MediaNetworkQuality,
  MediaRemoteParticipant,
  MediaScreenShareMode,
  MediaSendQuality,
  MediaVideoTarget,
} from "@xom/core/ports/media-client";
import {
  canSendMediaRenew,
  isMediaIdle,
  keepMediaRoom,
  planProximity,
  shouldRenewMediaToken,
  spaceRoomLive,
  tileDistance,
  zoneHasCompany,
  zoneRoomLive,
} from "@xom/core/rules/proximity";
import type { ServerMessage } from "@xom/protocol";
import type {
  MediaErrorKind,
  MediaErrorView,
  MediaParticipantView,
  MediaRoomKind,
  MediaRoomStatus,
  MediaSessionDeps,
  MediaSnapshot,
  RhythmBreak,
} from "#src/lib/media/types.ts";

type Granted = Extract<ServerMessage, { type: "media:granted" }>;
type Revoked = Extract<ServerMessage, { type: "media:revoked" }>;

interface Slot {
  grant: Granted | null;
  client: MediaClient | null;
  status: MediaRoomStatus;
  connecting: boolean;
  generation: number;
  remotes: readonly MediaRemoteParticipant[];
  network: MediaNetworkQuality;
}

const KINDS: readonly MediaRoomKind[] = ["space", "zone"];

const PUBLISHING_SEND_GAP_MS = 300;

function emptySlot(): Slot {
  return {
    grant: null,
    client: null,
    status: "idle",
    connecting: false,
    generation: 0,
    remotes: [],
    network: "unknown",
  };
}

function sameMembers(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

function sameBreak(a: RhythmBreak | null, b: RhythmBreak | null): boolean {
  return a?.zoneId === b?.zoneId && a?.endsAt === b?.endsAt;
}

export const IDLE_MEDIA_SNAPSHOT: MediaSnapshot = {
  rooms: { space: "idle", zone: "idle" },
  activeRoom: null,
  standby: false,
  canPublish: false,
  canShareScreen: false,
  localMic: false,
  localSpeaking: false,
  localCamera: false,
  localScreenShare: false,
  localScreenSurface: null,
  participants: [],
  network: "unknown",
  errors: [],
};

export class MediaSession {
  private readonly slots: Record<MediaRoomKind, Slot> = { space: emptySlot(), zone: emptySlot() };
  private active: MediaRoomKind | null = null;
  private standby = false;
  private live = false;
  private lastLiveAt: number | null = null;
  private lastActivityAt: number;
  private pendingScreenShare: MediaScreenShareMode | null = null;
  private sentPublishing: boolean | null = false;
  private lastPublishingSentAt: number | null = null;
  private desiredMic = false;
  private desiredCamera = false;
  private rhythmBreak: RhythmBreak | null = null;
  private breakMicSettled = false;
  private breakMicOpen = false;
  private breakMicDeclined: RhythmBreak | null = null;
  private actualMic = false;
  private actualCamera = false;
  private actualScreenShare = false;
  private switching = false;
  private lastRenewAt: number | null = null;
  private awaitingToken: MediaRoomKind | null = null;
  private automaticReconnect: { kind: MediaRoomKind; generation: number; detail?: string } | null = null;
  private automaticReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly errors = new Map<MediaErrorKind, MediaErrorView>();
  private readonly inRange = new Map<string, boolean>();
  private readonly appliedSubscription = new Map<string, string>();
  private readonly appliedVolume = new Map<string, number>();
  private visibleVideo: ReadonlySet<string> | null = null;
  private readonly listeners = new Set<() => void>();
  private unsubscribeSettings: (() => void) | null = null;
  private appliedDevices: Record<MediaDeviceKind, string | null> = {
    microphone: null,
    camera: null,
    speaker: null,
  };
  private appliedSendQuality: MediaSendQuality | null = null;
  private snapshot: MediaSnapshot = IDLE_MEDIA_SNAPSHOT;
  private signature = "";

  constructor(private readonly deps: MediaSessionDeps) {
    this.lastActivityAt = deps.now();
  }

  start(): void {
    this.lastActivityAt = this.deps.now();
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = this.deps.settings.subscribe(() => void this.onSettingsChanged());
  }

  stop(): void {
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = null;
    for (const kind of KINDS) this.teardown(kind);
    for (const kind of KINDS) this.slots[kind].grant = null;
    this.active = null;
    this.standby = false;
    this.live = false;
    this.lastLiveAt = null;
    this.awaitingToken = null;
    this.desiredMic = false;
    this.desiredCamera = false;
    this.rhythmBreak = null;
    this.breakMicSettled = false;
    this.breakMicOpen = false;
    this.breakMicDeclined = null;
    this.actualScreenShare = false;
    this.pendingScreenShare = null;
    this.refresh();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): MediaSnapshot => this.snapshot;

  recordActivity(): void {
    this.lastActivityAt = this.deps.now();
    if (this.standby) this.evaluateRoom(this.lastActivityAt);
  }

  handleMessage(msg: ServerMessage): void {
    if (msg.type === "media:granted") void this.onGranted(msg);
    else if (msg.type === "media:revoked") this.onRevoked(msg);
    else if (msg.type === "space:snapshot") this.onSocketResumed();
  }

  async toggleMic(): Promise<void> {
    if (!this.canPublish()) return;
    this.desiredMic = !this.desiredMic;
    this.breakMicOpen = false;
    if (this.rhythmBreak && !this.desiredMic) this.breakMicDeclined = this.rhythmBreak;
    this.clearError("microphone");
    this.evaluateRoom(this.deps.now());
    await this.applyLocal();
  }

  async setRhythmBreak(next: RhythmBreak | null): Promise<void> {
    if (sameBreak(this.rhythmBreak, next)) return;
    const closed = this.closeBreakMic();
    this.rhythmBreak = next;
    this.breakMicSettled = sameBreak(this.breakMicDeclined, next);
    const opened = this.openBreakMic();
    if (!closed && !opened) return;
    this.evaluateRoom(this.deps.now());
    await this.applyLocal();
  }

  private openBreakMic(): boolean {
    const grant = this.slots.zone.grant;
    if (!this.rhythmBreak || this.breakMicSettled || grant?.zoneId !== this.rhythmBreak.zoneId) return false;
    this.breakMicSettled = true;
    if (!grant.canPublish || this.desiredMic) return false;
    this.desiredMic = true;
    this.breakMicOpen = true;
    this.clearError("microphone");
    return true;
  }

  private closeBreakMic(): boolean {
    if (!this.breakMicOpen) return false;
    this.breakMicOpen = false;
    this.desiredMic = false;
    return true;
  }

  async toggleCamera(): Promise<void> {
    if (!this.canPublish()) return;
    this.desiredCamera = !this.desiredCamera;
    this.clearError("camera");
    this.evaluateRoom(this.deps.now());
    await this.applyLocal();
  }

  async startScreenShare(mode?: MediaScreenShareMode): Promise<void> {
    if (!this.canShareScreen()) return;
    this.clearError("screen");
    const chosen = mode ?? this.deps.settings.get().screenShareMode;
    if (this.standby) {
      this.pendingScreenShare = chosen;
      this.evaluateRoom(this.deps.now());
      this.refresh();
      return;
    }
    const client = this.slots.zone.client;
    if (!client) return;
    await this.shareScreen(client, chosen);
  }

  private async shareScreen(client: MediaClient, mode: MediaScreenShareMode): Promise<void> {
    const result = await client.setScreenShareEnabled(true, mode);
    if (result.ok) {
      this.actualScreenShare = true;
    } else {
      this.actualScreenShare = false;
      if (result.error !== "cancelled")
        this.errors.set("screen", { kind: "screen", code: result.error, room: "zone" });
    }
    this.refresh();
  }

  attachScreenShare(userId: string, target: MediaVideoTarget): () => void {
    const kind = this.active;
    const client = kind ? this.slots[kind].client : null;
    return client?.attachScreenShare(userId, target) ?? (() => {});
  }

  async stopScreenShare(): Promise<void> {
    this.pendingScreenShare = null;
    const client = this.slots.zone.client;
    if (!client) {
      if (this.actualScreenShare) {
        this.actualScreenShare = false;
        this.refresh();
      }
      return;
    }
    await client.setScreenShareEnabled(false);
    this.actualScreenShare = false;
    this.clearError("screen");
    this.refresh();
  }

  setVisibleVideoUsers(userIds: readonly string[] | null): void {
    const next = userIds === null ? null : new Set(userIds);
    const previous = this.visibleVideo;
    if (next === null || previous === null ? next === previous : sameMembers(previous, next)) return;
    this.visibleVideo = next;
    this.updateSubscriptions();
    this.refresh();
  }

  clearError(kind: MediaErrorKind): void {
    if (this.errors.delete(kind)) this.refresh();
  }

  async retry(): Promise<void> {
    this.clearError("room");
    const kind = this.active;
    if (!kind || this.standby) return;
    const grant = this.slots[kind].grant;
    if (!grant) return;
    this.cancelAutomaticReconnect();
    if (grant.expiresAt <= this.deps.now()) {
      this.renewBeforeReconnect(kind, grant.mediaRoom);
      return;
    }
    this.awaitingToken = null;
    await this.connect(kind, false);
  }

  tick(): void {
    const now = this.deps.now();
    const kind = this.active;
    const slot = kind ? this.slots[kind] : null;
    const due = slot?.client && slot.grant && shouldRenewMediaToken(slot.grant.expiresAt, now);
    if (kind && slot?.grant && (due || this.awaitingToken === kind)) {
      this.requestRenew(slot.grant.mediaRoom, now);
    }
    if (this.hearsSpeech()) this.lastActivityAt = now;
    this.evaluateRoom(now);
    this.updateSubscriptions();
    this.refresh();
  }

  private canPublish(): boolean {
    const kind = this.active;
    if (!kind) return false;
    const slot = this.slots[kind];
    if (this.standby) return slot.grant?.canPublish ?? false;
    return slot.status === "connected" && (slot.grant?.canPublish ?? false);
  }

  private canShareScreen(): boolean {
    if (this.active !== "zone" || !this.canPublish()) return false;
    return !this.standby || this.zoneHasCompany();
  }

  private wantsPublishing(): boolean {
    const kind = this.active;
    if (!kind) return false;
    if (this.actualScreenShare || this.pendingScreenShare !== null) return true;
    const publish = this.slots[kind].grant?.canPublish ?? false;
    return publish && (this.desiredMic || this.desiredCamera);
  }

  private syncPublishing(now: number): void {
    const kind = this.active;
    const publishing = kind !== null && this.wantsPublishing() && !this.isIdle(kind, now);
    if (publishing === this.sentPublishing) return;
    if (this.lastPublishingSentAt !== null && now - this.lastPublishingSentAt < PUBLISHING_SEND_GAP_MS)
      return;
    if (!this.deps.sendPublishing(publishing)) return;
    this.sentPublishing = publishing;
    this.lastPublishingSentAt = now;
  }

  private hearsSpeech(): boolean {
    if (this.localSpeaking()) return true;
    const kind = this.active;
    if (!kind) return false;
    const slot = this.slots[kind];
    if (!slot.client || slot.status !== "connected") return false;
    return slot.remotes.some((r) => r.speaking && (kind === "zone" || this.inRange.get(r.userId)));
  }

  private zoneHasCompany(): boolean {
    const zoneId = this.slots.zone.grant?.zoneId ?? null;
    if (zoneId === null) return false;
    const mates = this.deps.world.otherAvatars().filter((a) => a.zoneId === zoneId).length;
    return zoneHasCompany(mates, this.deps.world.zoneRecording(zoneId));
  }

  private roomLive(kind: MediaRoomKind): boolean {
    const others = this.deps.world.otherAvatars();
    const selfPublishing = this.wantsPublishing();
    if (kind === "zone") {
      const zoneId = this.slots.zone.grant?.zoneId ?? null;
      if (zoneId === null) return false;
      const mates = others.filter((a) => a.zoneId === zoneId);
      return zoneRoomLive({
        othersInZone: mates.length,
        othersPublishing: mates.filter((a) => a.publishing).length,
        recording: this.deps.world.zoneRecording(zoneId),
        selfPublishing,
      });
    }
    const self = this.deps.world.selfPosition();
    if (!self) {
      this.live = false;
      return false;
    }
    const peers = others
      .filter((a) => a.zoneId === null)
      .map((a) => ({ distanceTiles: tileDistance(self, a), publishing: a.publishing }));
    this.live = spaceRoomLive(peers, selfPublishing, this.live);
    return this.live;
  }

  private isIdle(kind: MediaRoomKind, now: number): boolean {
    const zoneId = kind === "zone" ? (this.slots.zone.grant?.zoneId ?? null) : null;
    const recording = zoneId !== null && this.deps.world.zoneRecording(zoneId);
    return isMediaIdle({
      sinceActivityMs: now - this.lastActivityAt,
      pageVisible: this.isPageVisible(),
      exempt: this.actualScreenShare || recording,
    });
  }

  private evaluateRoom(now: number): void {
    const kind = this.active;
    if (!kind || !this.slots[kind].grant) return;
    const live = this.roomLive(kind);
    if (live) this.lastLiveAt = now;
    const idle = this.isIdle(kind, now);
    if (this.standby) {
      if (live && !idle) this.wake(kind, now);
      return;
    }
    if (idle || !keepMediaRoom(live, this.lastLiveAt, now)) this.sleep(kind);
  }

  private sleep(kind: MediaRoomKind): void {
    this.teardown(kind);
    this.standby = true;
    if (this.awaitingToken === kind) this.awaitingToken = null;
    if (this.errors.get("room")?.room === kind) this.errors.delete("room");
    this.refresh();
  }

  private wake(kind: MediaRoomKind, now: number): void {
    const grant = this.slots[kind].grant;
    if (!grant) return;
    this.standby = false;
    if (grant.expiresAt <= now) {
      this.renewBeforeReconnect(kind, grant.mediaRoom);
      this.refresh();
      return;
    }
    void this.connect(kind, false);
  }

  private requestRenew(mediaRoom: string, now: number): void {
    if (!canSendMediaRenew(this.lastRenewAt, now)) return;
    if (this.deps.sendRenew(mediaRoom)) this.lastRenewAt = now;
  }

  private onSocketResumed(): void {
    this.lastRenewAt = null;
    this.sentPublishing = null;
    this.lastPublishingSentAt = null;
    const zone = this.slots.zone.grant;
    if (!zone) return;
    if (this.deps.world.selfZoneId() === zone.zoneId) {
      this.requestRenew(zone.mediaRoom, this.deps.now());
      return;
    }
    this.leaveZone();
  }

  private async onGranted(grant: Granted): Promise<void> {
    const kind: MediaRoomKind = grant.zoneId === null ? "space" : "zone";
    const slot = this.slots[kind];
    const previous = slot.grant;
    slot.grant = grant;
    if (kind === "zone") {
      if (previous?.zoneId !== grant.zoneId) this.closeBreakMic();
      this.openBreakMic();
    }
    if (kind === "space" && this.active === "zone") return;
    if (this.active === kind && this.standby) {
      this.refresh();
      return;
    }
    const sameRoom = previous?.mediaRoom === grant.mediaRoom;
    if (sameRoom && slot.client && slot.status === "connected" && this.active === kind) {
      if (previous.canPublish !== grant.canPublish) await this.connect(kind, true);
      return;
    }
    await this.activate(kind);
  }

  private onRevoked(msg: Revoked): void {
    if (this.slots.zone.grant?.mediaRoom === msg.mediaRoom) {
      this.leaveZone();
      return;
    }
    if (this.slots.space.grant?.mediaRoom === msg.mediaRoom) {
      this.teardown("space");
      this.slots.space.grant = null;
      this.awaitingToken = null;
      if (this.active === "space") {
        this.active = null;
        this.standby = false;
      }
      this.refresh();
    }
  }

  private leaveZone(): void {
    this.closeBreakMic();
    this.teardown("zone");
    this.slots.zone.grant = null;
    if (!this.slots.space.grant) {
      this.active = null;
      this.standby = false;
      this.awaitingToken = null;
      this.refresh();
      return;
    }
    void this.activate("space");
  }

  private renewBeforeReconnect(kind: MediaRoomKind, mediaRoom: string): void {
    this.awaitingToken = kind;
    this.requestRenew(mediaRoom, this.deps.now());
  }

  private dropped(kind: MediaRoomKind, cause: MediaDisconnectCause, detail?: string): void {
    if (cause === "removed" && kind === "zone") {
      this.leaveZone();
      return;
    }
    const slot = this.slots[kind];
    const wasConnecting = slot.connecting;
    slot.generation += 1;
    slot.client = null;
    slot.status = "failed";
    slot.connecting = false;
    this.switching = false;
    slot.remotes = [];
    this.actualMic = false;
    this.actualCamera = false;
    if (kind === "zone") this.actualScreenShare = false;
    slot.network = "unknown";
    this.warnRoomFailure("connection_failed", detail);
    if (cause === "dropped" && this.active === kind && !wasConnecting) {
      this.errors.delete("room");
      this.scheduleAutomaticReconnect(kind, slot.generation, detail);
    } else {
      this.setRoomError(kind, "connection_failed", detail);
    }
    this.refresh();
  }

  private async activate(kind: MediaRoomKind): Promise<void> {
    const other: MediaRoomKind = kind === "space" ? "zone" : "space";
    this.teardown(other);
    if (this.active !== kind) {
      this.live = false;
      this.lastLiveAt = null;
    }
    this.active = kind;
    this.awaitingToken = null;
    const now = this.deps.now();
    const live = this.roomLive(kind);
    if (live) this.lastLiveAt = now;
    if (!live || this.isIdle(kind, now)) {
      if (this.slots[kind].client) this.teardown(kind);
      this.standby = true;
      this.refresh();
      return;
    }
    this.standby = false;
    const grant = this.slots[kind].grant;
    if (grant && grant.expiresAt <= now) {
      this.renewBeforeReconnect(kind, grant.mediaRoom);
      this.refresh();
      return;
    }
    await this.connect(kind, false);
  }

  private async connect(kind: MediaRoomKind, quiet: boolean): Promise<void> {
    const slot = this.slots[kind];
    const grant = slot.grant;
    if (!grant) return;
    this.cancelAutomaticReconnect();
    if (this.awaitingToken === kind) this.awaitingToken = null;
    const previousClient = slot.client;
    const generation = ++slot.generation;
    slot.client = null;
    slot.connecting = true;
    if (previousClient) void previousClient.disconnect().catch(() => {});
    if (!quiet) slot.status = "connecting";
    this.switching = true;
    this.actualMic = false;
    this.actualCamera = false;
    this.refresh();
    let factory: Awaited<ReturnType<MediaSessionDeps["loadFactory"]>>;
    try {
      factory = await this.deps.loadFactory(grant.url);
    } catch {
      this.failRoom(kind, generation, "connection_failed");
      return;
    }
    if (slot.generation !== generation) return;
    const client = factory(this.eventsFor(kind, generation));
    slot.client = client;
    slot.network = "unknown";
    const result = await client.connect({ url: grant.url, token: grant.token });
    if (slot.generation !== generation) {
      void client.disconnect().catch(() => {});
      return;
    }
    if (!result.ok) {
      slot.client = null;
      this.failRoom(kind, generation, result.error, result.detail);
      return;
    }
    slot.connecting = false;
    slot.status = "connected";
    this.errors.delete("room");
    await this.applySendQuality(client);
    await this.applyDevices(client);
    await this.applyLocal();
    if (slot.generation !== generation) return;
    const pendingScreenShare = kind === "zone" ? this.pendingScreenShare : null;
    if (pendingScreenShare !== null) {
      this.pendingScreenShare = null;
      await this.shareScreen(client, pendingScreenShare);
      if (slot.generation !== generation) return;
    }
    this.switching = false;
    this.inRange.clear();
    this.appliedSubscription.clear();
    this.appliedVolume.clear();
    slot.remotes = client.participants();
    this.updateSubscriptions();
    this.refresh();
  }

  private failRoom(
    kind: MediaRoomKind,
    generation: number,
    code: MediaClientErrorCode,
    detail?: string,
  ): void {
    const slot = this.slots[kind];
    if (slot.generation !== generation) return;
    slot.status = "failed";
    slot.connecting = false;
    this.switching = false;
    if (kind === "zone") this.pendingScreenShare = null;
    this.warnRoomFailure(code, detail);
    this.setRoomError(kind, code, detail);
    this.refresh();
  }

  private warnRoomFailure(code: MediaClientErrorCode, detail?: string): void {
    console.warn("[media]", "room", code, detail);
  }

  private setRoomError(kind: MediaRoomKind, code: MediaClientErrorCode, detail?: string): void {
    this.errors.set("room", {
      kind: "room",
      code,
      room: kind,
      ...(detail ? { detail } : {}),
    });
  }

  private scheduleAutomaticReconnect(kind: MediaRoomKind, generation: number, detail?: string): void {
    this.cancelAutomaticReconnect();
    this.automaticReconnect = { kind, generation, ...(detail ? { detail } : {}) };
    this.automaticReconnectTimer = setTimeout(() => {
      const pending = this.automaticReconnect;
      this.automaticReconnect = null;
      this.automaticReconnectTimer = null;
      if (!pending) return;
      const slot = this.slots[pending.kind];
      if (
        this.active !== pending.kind ||
        slot.generation !== pending.generation ||
        slot.status !== "failed"
      ) {
        return;
      }
      if (!this.isPageVisible()) {
        this.setRoomError(pending.kind, "connection_failed", pending.detail);
        this.refresh();
        return;
      }
      const grant = slot.grant;
      if (!grant) {
        this.setRoomError(pending.kind, "connection_failed", pending.detail);
        this.refresh();
        return;
      }
      if (grant.expiresAt <= this.deps.now()) {
        this.renewBeforeReconnect(pending.kind, grant.mediaRoom);
        return;
      }
      void this.connect(pending.kind, false);
    }, 2_000);
  }

  private cancelAutomaticReconnect(): void {
    if (this.automaticReconnectTimer !== null) clearTimeout(this.automaticReconnectTimer);
    this.automaticReconnect = null;
    this.automaticReconnectTimer = null;
  }

  private isPageVisible(): boolean {
    return (
      this.deps.isPageVisible?.() ??
      (typeof document === "undefined" || document.visibilityState === "visible")
    );
  }

  private teardown(kind: MediaRoomKind): void {
    const slot = this.slots[kind];
    if (kind === "zone") this.pendingScreenShare = null;
    if (this.automaticReconnect?.kind === kind) this.cancelAutomaticReconnect();
    slot.generation += 1;
    const client = slot.client;
    slot.client = null;
    slot.status = "idle";
    slot.connecting = false;
    slot.remotes = [];
    slot.network = "unknown";
    if (this.active === kind) {
      this.actualMic = false;
      this.actualCamera = false;
      if (kind === "zone") this.actualScreenShare = false;
      this.inRange.clear();
      this.appliedSubscription.clear();
      this.appliedVolume.clear();
    }
    if (client) void client.disconnect().catch(() => {});
  }

  private eventsFor(kind: MediaRoomKind, generation: number): MediaClientEvents {
    const slot = this.slots[kind];
    return {
      onParticipantsChanged: (participants) => {
        if (slot.generation !== generation) return;
        slot.remotes = participants;
        this.updateSubscriptions();
        this.refresh();
      },
      onNetworkChanged: (quality) => {
        if (slot.generation !== generation) return;
        slot.network = quality;
        this.refresh();
      },
      onDisconnected: (cause, detail) => {
        if (slot.generation !== generation) return;
        this.dropped(kind, cause, detail);
      },
      onDeviceError: (device, code) => {
        if (slot.generation !== generation) return;
        this.deviceFailed(device, code);
      },
      onScreenShareEnded: () => {
        if (slot.generation !== generation || kind !== "zone") return;
        if (this.actualScreenShare) {
          this.actualScreenShare = false;
          this.refresh();
        }
      },
    };
  }

  private deviceFailed(device: MediaDeviceKind, code: MediaClientErrorCode): void {
    if (device === "microphone") {
      this.desiredMic = false;
      this.breakMicOpen = false;
      this.actualMic = false;
    } else if (device === "camera") {
      this.desiredCamera = false;
      this.actualCamera = false;
    }
    this.errors.set(device, { kind: device, code, room: this.active });
    this.refresh();
  }

  private async applyLocal(): Promise<void> {
    const kind = this.active;
    const client = kind ? this.slots[kind].client : null;
    if (!kind || !client || this.slots[kind].status !== "connected") {
      this.refresh();
      return;
    }
    const publish = this.slots[kind].grant?.canPublish ?? false;
    const wantMic = this.desiredMic && publish;
    const wantCamera = this.desiredCamera && publish;
    if (wantMic !== this.actualMic) {
      const result = await client.setMicEnabled(wantMic);
      if (this.slots[kind].client !== client) return;
      if (result.ok) this.actualMic = wantMic;
      else this.deviceFailed("microphone", result.error);
      if (result.ok && wantMic && !this.desiredMic) {
        await this.applyLocal();
        return;
      }
    }
    if (wantCamera !== this.actualCamera) {
      const result = await client.setCameraEnabled(wantCamera);
      if (result.ok) this.actualCamera = wantCamera;
      else this.deviceFailed("camera", result.error);
    }
    this.refresh();
  }

  private async applySendQuality(client: MediaClient): Promise<void> {
    const wanted = this.deps.settings.get().videoSend;
    this.appliedSendQuality = wanted;
    const result = await client.setSendQuality(wanted);
    if (!result.ok) this.errors.set("camera", { kind: "camera", code: result.error, room: this.active });
  }

  private async applyDevices(client: MediaClient): Promise<void> {
    const s = this.deps.settings.get();
    const wanted: Record<MediaDeviceKind, string | null> = {
      microphone: s.micDeviceId,
      camera: s.cameraDeviceId,
      speaker: s.speakerDeviceId,
    };
    for (const kind of ["microphone", "camera", "speaker"] as const) {
      const id = wanted[kind];
      if (id === null) continue;
      const result = await client.setDevice(kind, id);
      if (!result.ok) this.errors.set(kind, { kind, code: result.error, room: this.active });
    }
    this.appliedDevices = wanted;
  }

  private async onSettingsChanged(): Promise<void> {
    const kind = this.active;
    const client = kind ? this.slots[kind].client : null;
    if (!client) return;
    const s = this.deps.settings.get();
    if (s.videoSend !== this.appliedSendQuality) await this.applySendQuality(client);
    const wanted: Record<MediaDeviceKind, string | null> = {
      microphone: s.micDeviceId,
      camera: s.cameraDeviceId,
      speaker: s.speakerDeviceId,
    };
    for (const device of ["microphone", "camera", "speaker"] as const) {
      if (wanted[device] === this.appliedDevices[device]) continue;
      const result = await client.setDevice(device, wanted[device]);
      if (!result.ok) this.errors.set(device, { kind: device, code: result.error, room: kind });
    }
    this.appliedDevices = wanted;
    this.appliedSubscription.clear();
    this.appliedVolume.clear();
    this.updateSubscriptions();
    this.refresh();
  }

  private updateSubscriptions(): void {
    const kind = this.active;
    if (!kind) return;
    const slot = this.slots[kind];
    const client = slot.client;
    if (!client || slot.status !== "connected") return;
    const settings = this.deps.settings.get();
    const master = (settings.meetingVolume * settings.masterVolume) / 10_000;
    const receiveVideo = settings.videoReceive !== "audio_only";
    client.setReceiveVideoQuality(settings.videoReceive === "data_saver" ? "low" : "auto");
    const present = new Set(slot.remotes.map((r) => r.userId));
    for (const id of [...this.inRange.keys()]) if (!present.has(id)) this.inRange.delete(id);
    for (const id of [...this.appliedSubscription.keys()])
      if (!present.has(id)) this.appliedSubscription.delete(id);
    for (const id of [...this.appliedVolume.keys()]) if (!present.has(id)) this.appliedVolume.delete(id);

    const apply = (
      userId: string,
      audio: boolean,
      wantsVideo: boolean,
      wantsScreen: boolean,
      volume: number,
    ) => {
      const video = wantsVideo && (this.visibleVideo?.has(userId) ?? true);
      const key = `${audio}:${video}:${wantsScreen}`;
      if (this.appliedSubscription.get(userId) !== key) {
        this.appliedSubscription.set(userId, key);
        client.setSubscription(userId, { audio, video, screenShare: wantsScreen });
      }
      const rounded = Math.round(volume * 100) / 100;
      if (this.appliedVolume.get(userId) !== rounded) {
        this.appliedVolume.set(userId, rounded);
        client.setParticipantVolume(userId, rounded);
      }
    };

    if (kind === "zone") {
      for (const r of slot.remotes)
        apply(r.userId, true, receiveVideo, receiveVideo && Boolean(r.screenShareOn), master);
      return;
    }
    const self = this.deps.world.selfPosition();
    const candidates = slot.remotes.map((r) => {
      const pos = this.deps.world.positionOf(r.userId);
      return {
        userId: r.userId,
        distanceTiles: self && pos ? tileDistance(self, pos) : Number.POSITIVE_INFINITY,
        wasInRange: this.inRange.get(r.userId) ?? false,
      };
    });
    for (const d of planProximity(candidates)) {
      this.inRange.set(d.userId, d.inRange);
      apply(d.userId, d.audio, d.video && receiveVideo, false, d.volume * master);
    }
  }

  private buildParticipants(): MediaParticipantView[] {
    const kind = this.active;
    if (!kind) return [];
    const slot = this.slots[kind];
    const client = slot.client;
    if (!client || slot.status !== "connected") return [];
    const self = this.deps.world.selfPosition();
    const out: MediaParticipantView[] = [];
    for (const r of slot.remotes) {
      if (kind === "space" && !this.inRange.get(r.userId)) continue;
      const display = this.deps.world.displayOf(r.userId);
      const pos = this.deps.world.positionOf(r.userId);
      const userId = r.userId;
      out.push({
        userId,
        displayName: display?.displayName ?? r.name,
        handle: display?.handle ?? null,
        speaking: r.speaking,
        micOn: r.micOn,
        cameraOn: r.cameraOn,
        videoActive: r.cameraOn && r.videoSubscribed,
        screenShareOn: Boolean(r.screenShareOn),
        screenShareActive: Boolean(r.screenShareOn && r.screenShareSubscribed),
        volume: this.appliedVolume.get(userId) ?? 0,
        distanceTiles: kind === "space" && self && pos ? tileDistance(self, pos) : null,
        attachVideo: (target) => slot.client?.attachVideo(userId, target) ?? (() => {}),
        attachScreenShare: (target) => slot.client?.attachScreenShare(userId, target) ?? (() => {}),
      });
    }
    return out;
  }

  private localSpeaking(): boolean {
    const kind = this.active;
    const slot = kind ? this.slots[kind] : null;
    if (!slot?.client || slot.status !== "connected") return false;
    return this.reported(this.desiredMic, this.actualMic) && slot.client.localSpeaking();
  }

  private reported(desired: boolean, actual: boolean): boolean {
    const grant = this.active ? this.slots[this.active].grant : null;
    if (this.standby) return desired && (grant?.canPublish ?? false);
    if (!this.switching || !grant) return actual;
    return desired && grant.canPublish;
  }

  private refresh(): void {
    this.syncPublishing(this.deps.now());
    const kind = this.active;
    const participants = this.buildParticipants();
    const next: MediaSnapshot = {
      rooms: { space: this.slots.space.status, zone: this.slots.zone.status },
      activeRoom: kind,
      standby: this.standby,
      canPublish: this.canPublish(),
      canShareScreen: this.canShareScreen(),
      localMic: this.reported(this.desiredMic, this.actualMic),
      localSpeaking: this.localSpeaking(),
      localCamera: this.reported(this.desiredCamera, this.actualCamera),
      localScreenShare: this.active === "zone" && this.actualScreenShare,
      localScreenSurface:
        this.active === "zone" && this.actualScreenShare
          ? (this.slots.zone.client?.localScreenSurface() ?? null)
          : null,
      participants,
      network: kind ? this.slots[kind].network : "unknown",
      errors: [...this.errors.values()],
    };
    const signature = JSON.stringify({
      ...next,
      participants: participants.map((p) => ({
        ...p,
        attachVideo: undefined,
        attachScreenShare: undefined,
        distanceTiles: p.distanceTiles === null ? null : Math.round(p.distanceTiles * 10),
      })),
    });
    if (signature === this.signature) return;
    this.signature = signature;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}
