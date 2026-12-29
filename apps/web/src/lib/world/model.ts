import { KNOCK_ADMIT_TTL_MS } from "@xom/core/rules";
import { isEmoteKey } from "@xom/core/rules/emote";
import { isEditableItem, placedItemColliders } from "@xom/core/rules/item-placement";
import { decideZoneEntry } from "@xom/core/rules/zone";
import {
  AutoWalk,
  AvatarPredictor,
  builtInDoorGates,
  ClockSync,
  coffeeRadioDistance,
  coffeeRadioDrawnReach,
  coffeeRadioReaches,
  type DoorGate,
  type DoorHooks,
  type DoorZoneSubject,
  LeadController,
  MAX_NEARBY_INTERACTABLES,
  type NearbyInteractable,
  nearbyInteractables,
  type PathContext,
  type PathPoint,
  type PongReading,
  pathContext,
  type SimMap,
  shapeBounds,
  syncDoors,
  zoneAtFoot,
} from "@xom/core/sim";
import {
  type Avatar,
  DIRS,
  type Look,
  type NpcKey,
  type ServerMessage,
  type SpaceItem,
  type ZoneRhythm,
} from "@xom/protocol";
import { TILE_PX } from "@xom/protocol/enums";
import type { ActiveMeetup, RecorderState } from "@xom/protocol/realtime";
import { timeRange } from "#src/lib/calendar/week.ts";
import { DEFAULT_TIME_ZONE } from "#src/lib/calendar/zoned-time.ts";
import type { PlacementPreview } from "#src/lib/world/item-placement-preview.ts";
import { type LockedDoorNear, lockedDoorNear } from "#src/lib/world/locked-door-near.ts";
import { MapPingBuffer } from "#src/lib/world/map-ping.ts";
import { spaceItemInteractables } from "#src/lib/world/space-item-interactables.ts";

export const PRIVATE_EVENT_TITLE = "Sự kiện riêng";

type RtChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

interface ClientDoorSubject extends DoorZoneSubject {
  self: boolean;
}

export const DELTA_INTERVAL_MS = 1000 / 15;
export const INTERPOLATION_DELAY_MS = 100;
export const SNAP_DISTANCE_PX = 96;
const MAX_INTERPOLATION_SAMPLES = 8;
const MAX_CHAT = 200;
const MAX_REMOVED_CHAT_IDS = 500;

export type Dir = (typeof DIRS)[number];

export interface PositionSample {
  x: number;
  y: number;
  t: number;
  dir?: Dir;
  moving?: boolean;
  elevation?: number;
}

type AvatarStateSample = Pick<PositionSample, "dir" | "moving" | "elevation">;

export interface PendingChatView {
  clientMsgId: string;
  channel: "space" | "zone";
  zoneId: string | null;
  senderId: string;
  text: string;
  createdAt: number;
  mentions: readonly string[];
  mentionAll: boolean;
  status: "sending" | "rejected";
  fileIds: readonly string[];
  chatImageIds: readonly string[];
}

export interface AvatarView {
  userId: string;
  shortId: number;
  handle: string;
  displayName: string;
  presence: Avatar["presence"];
  publishing: boolean;
  zoneId: string | null;
  dir: Dir;
  moving: boolean;
  look: Look;
  toX: number;
  toY: number;
  elevation: number;
  samples: PositionSample[];
}

export interface ZoneView {
  zoneId: string;
  mapKey: string;
  name: string;
  privacy: string;
  mode: string;
  locked: boolean;
  lockedBy: string | null;
  zoneRhythm: ZoneRhythm | null;
}

export interface KnockView {
  zoneId: string;
  userId: string;
  displayName: string;
  expiresAt: number;
}

export interface BlockedView {
  reason?: Extract<ServerMessage, { type: "zone:blocked" }>["reason"];
  zoneId: string;
  canKnock: boolean;
  at: number;
}

export type MyKnock = {
  zoneId: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
};

export interface BubbleView {
  chatMessageId: string;
  text: string;
  at: number;
}

export interface EmoteView {
  key: string;
  at: number;
}

export interface RejectedView {
  refType: string;
  code: string;
  detail?: string | undefined;
  retryAfterMs?: number | undefined;
}

export type Change = "none" | "positions" | "state";

export function dirFromState(state: number): Dir {
  return DIRS[state & 3] ?? "down";
}

export function positionAt(a: AvatarView, now: number): { x: number; y: number } {
  const samples = a.samples;
  if (samples.length === 0) return { x: a.toX, y: a.toY };
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last || samples.length === 1) return { x: first?.x ?? a.toX, y: first?.y ?? a.toY };
  const renderTime = now - INTERPOLATION_DELAY_MS;
  if (renderTime <= first.t) return { x: first.x, y: first.y };
  if (renderTime >= last.t) return { x: last.x, y: last.y };
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const next = samples[i];
    if (!prev || !next) continue;
    if (renderTime <= next.t) {
      const dt = next.t - prev.t;
      const k = dt > 0 ? (renderTime - prev.t) / dt : 1;
      return { x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k };
    }
  }
  return { x: last.x, y: last.y };
}

function stateSampleAt(a: AvatarView, now: number): PositionSample | undefined {
  const renderTime = now - INTERPOLATION_DELAY_MS;
  let selected = a.samples[0];
  for (const sample of a.samples) {
    if (sample.t > renderTime) break;
    selected = sample;
  }
  return selected;
}

export function retarget(a: AvatarView, x: number, y: number, now: number, state?: AvatarStateSample): void {
  const last = a.samples[a.samples.length - 1];
  const far = last ? Math.hypot(x - last.x, y - last.y) > SNAP_DISTANCE_PX : false;
  const sample: PositionSample = {
    x,
    y,
    t: now,
    dir: state?.dir ?? a.dir,
    moving: state?.moving ?? a.moving,
    elevation: state?.elevation ?? a.elevation,
  };
  if (!last || far) {
    a.samples = [sample];
  } else if (now <= last.t) {
    Object.assign(last, sample);
  } else {
    if (now - last.t > DELTA_INTERVAL_MS * 1.5) {
      a.samples.push({ ...last, t: now - DELTA_INTERVAL_MS });
    }
    a.samples.push(sample);
    if (a.samples.length > MAX_INTERPOLATION_SAMPLES) {
      a.samples = a.samples.slice(-MAX_INTERPOLATION_SAMPLES);
    }
  }
  a.toX = x;
  a.toY = y;
}

function viewOf(av: Avatar, now: number): AvatarView {
  return {
    userId: av.userId,
    shortId: av.shortId,
    handle: av.handle,
    displayName: av.displayName,
    presence: av.presence,
    publishing: av.publishing ?? false,
    zoneId: av.zoneId,
    dir: av.dir,
    moving: av.moving,
    look: av.look,
    toX: av.x,
    toY: av.y,
    elevation: av.elevation,
    samples: [{ x: av.x, y: av.y, t: now, dir: av.dir, moving: av.moving, elevation: av.elevation }],
  };
}

export class WorldModel {
  selfUserId = "";
  selfShortId = -1;
  role = "";
  ready = false;
  readonly avatars = new Map<number, AvatarView>();
  readonly zones = new Map<string, ZoneView>();
  readonly activeMeetups = new Map<string, ActiveMeetup>();
  timeZone = DEFAULT_TIME_ZONE;
  chat: RtChatMessage[] = [];
  pendingChat: PendingChatView[] = [];
  removedChatIds = new Set<string>();
  lastChatBeforeEntry = new Map<string, string>();
  readonly bubbles = new Map<string, BubbleView>();
  readonly emotes = new Map<string, EmoteView>();
  knocks: KnockView[] = [];
  readonly recorders = new Map<string, RecorderState>();
  recordingPrompt: Extract<ServerMessage, { type: "recorder:consent_requested" }> | null = null;
  blocked: BlockedView | null = null;
  myKnock: MyKnock | null = null;
  lastRejected: RejectedView | null = null;
  readonly clock = new ClockSync();
  readonly npcs = new Map<NpcKey, Extract<ServerMessage, { type: "npc:state" }>>();
  liveTables: ReadonlySet<string> = new Set();
  coffeeRadio: SpaceItem | null = null;
  liftedItemId: string | null = null;
  editingItems = false;
  readonly placedPurchases = new Map<string, SpaceItem>();
  private builtinNoteBoards: SpaceItem[] = [];
  private radioAction: NearbyInteractable | null = null;
  readonly lead = new LeadController();

  predictor: AvatarPredictor | null = null;
  placementPreview: PlacementPreview | null = null;
  private map: SimMap | null = null;

  get simMap(): SimMap | null {
    return this.map;
  }
  private readonly admitted = new Map<string, number>();
  private areas: Extract<ServerMessage, { type: "space:snapshot" }>["areas"] = [];
  areaUnlockedAt: number | null = null;
  zoneAccess: readonly string[] | null = null;
  private doorGates: readonly DoorGate<ClientDoorSubject>[] = [];
  doorHooks: DoorHooks = {};
  private localNow = 0;
  private readonly mapPingBuffer = new MapPingBuffer();
  readonly autoWalk = new AutoWalk({
    position: () => (this.ready ? (this.predictor?.simulated ?? null) : null),
    context: () => this.walkContext(),
  });

  mapPingsAt(now = performance.now()) {
    return this.mapPingBuffer.visible(this.selfZoneId, this.estimatedServerNow(now, Date.now()));
  }

  clearMapPings(): void {
    this.mapPingBuffer.clear();
  }

  walkTo(point: PathPoint): boolean {
    return this.autoWalk.walkTo(point);
  }

  get hasTableTennis(): boolean {
    return !!this.map?.interactables.some((item) => item.function === "table_tennis");
  }

  walkToTableTennisSouth(): boolean {
    const table = this.map?.interactables.find((item) => item.function === "table_tennis");
    const south = table?.shapes.map(shapeBounds).sort((a, b) => b.bottom - a.bottom)[0];
    return !!south && this.walkTo({ x: (south.left + south.right) / 2, y: (south.top + south.bottom) / 2 });
  }

  unstuck(): void {
    this.autoWalk.cancel();
  }

  private walkContext(): PathContext | null {
    if (!this.map || !this.predictor || !this.ready) return null;
    return pathContext<ClientDoorSubject>({
      map: this.map,
      gates: this.doorGates,
      subject: { ...this.predictor.simulated, self: true },
      entry: (zoneId) => this.entryVerdict(zoneId),
      now: this.localNow,
    });
  }

  addPlacedItem(spaceItem: Extract<ServerMessage, { type: "item:placed" }>["spaceItem"]): boolean {
    if (!isEditableItem(spaceItem) || spaceItem.stored) return false;
    this.placedPurchases.set(spaceItem.spaceItemId, spaceItem);
    this.map?.addColliders(spaceItem.spaceItemId, placedItemColliders(spaceItem));
    return true;
  }

  removePlacedItem(spaceItemId: string): boolean {
    this.map?.addColliders(spaceItemId, []);
    return this.placedPurchases.delete(spaceItemId);
  }

  liftItem(spaceItemId: string | null): void {
    this.liftedItemId = spaceItemId;
    this.syncColliders();
  }

  get builtinItems(): SpaceItem[] {
    return this.coffeeRadio ? [...this.builtinNoteBoards, this.coffeeRadio] : this.builtinNoteBoards;
  }

  spaceItemOf(spaceItemId: string): SpaceItem | undefined {
    return (
      this.placedPurchases.get(spaceItemId) ??
      this.builtinItems.find((item) => item.spaceItemId === spaceItemId)
    );
  }

  private syncColliders(): void {
    this.map?.clearColliders();
    for (const [id, item] of this.placedPurchases)
      if (id !== this.liftedItemId) this.map?.addColliders(id, placedItemColliders(item));
  }

  setMap(map: SimMap): void {
    this.autoWalk.cancel();
    this.clearMapPings();
    this.map = map;
    this.syncColliders();
    this.doorGates = builtInDoorGates<ClientDoorSubject>(map, (subject, zoneId) =>
      this.entryVerdict(zoneId, subject.self),
    );
    this.predictor = new AvatarPredictor({
      map,
      entry: (zoneId) => this.entryVerdict(zoneId),
      syncDoors: (x, y, elevation) => this.syncDoorsAround(x, y, elevation),
    });
    this.syncAreas();
    const me = this.self;
    if (this.ready && me)
      this.predictor.reset(me.toX, me.toY, this.mapZoneIdOf(me.zoneId), this.localNow, me.elevation);
  }

  private syncAreas(): void {
    for (const a of this.areas) if (a.state === "unlocked") this.map?.unlockArea(a.areaKey);
  }

  advance(now: number): void {
    this.localNow = now;
  }

  recordPong(pong: PongReading & { late: number; slackMs?: number }, clientRecvTime: number): void {
    this.clock.recordPong(pong, clientRecvTime);
    this.lead.recordPong({ late: pong.late, slackMs: pong.slackMs });
  }

  estimatedServerNow(clientNow: number, fallbackEpochMs: number): number {
    return this.clock.hasOffset ? this.clock.serverNow(clientNow) : fallbackEpochMs;
  }

  addPendingChat(
    clientMsgId: string,
    channel: "space" | "zone",
    text: string,
    now: number,
    mentions: readonly string[] = [],
    mentionAll = false,
    fileIds: readonly string[] = [],
    chatImageIds: readonly string[] = [],
  ): void {
    if (this.pendingChat.some((p) => p.clientMsgId === clientMsgId)) return;
    this.pendingChat = [
      ...this.pendingChat,
      {
        clientMsgId,
        channel,
        zoneId: channel === "zone" ? this.selfZoneId : null,
        senderId: this.selfUserId,
        text,
        createdAt: now,
        mentions: [...mentions],
        mentionAll,
        status: "sending",
        fileIds: [...fileIds],
        chatImageIds: [...chatImageIds],
      },
    ];
  }

  retryPendingChat(oldClientMsgId: string, newClientMsgId: string, now: number): boolean {
    const pending = this.pendingChat.find((item) => item.clientMsgId === oldClientMsgId);
    if (!pending) return false;
    this.pendingChat = this.pendingChat.map((item) =>
      item.clientMsgId === oldClientMsgId
        ? { ...item, clientMsgId: newClientMsgId, createdAt: now, status: "sending" }
        : item,
    );
    if (this.lastRejected?.refType === "chat:send") this.lastRejected = null;
    return true;
  }

  positionOf(a: AvatarView, now: number): { x: number; y: number } {
    if (this.predictor && a.shortId === this.selfShortId && this.ready) return this.predictor.position(now);
    return positionAt(a, now);
  }

  elevationOf(a: AvatarView, now = this.localNow): number {
    if (this.predictor && a.shortId === this.selfShortId && this.ready)
      return this.predictor.simulated.elevation;
    return stateSampleAt(a, now)?.elevation ?? a.elevation;
  }

  poseOf(a: AvatarView, now = this.localNow): { dir: Dir; moving: boolean } {
    const own = this.predictor && a.shortId === this.selfShortId && this.ready ? this.predictor : null;
    if (own?.facing) return { dir: own.facing, moving: own.moving };
    const sample = stateSampleAt(a, now);
    return { dir: sample?.dir ?? a.dir, moving: sample?.moving ?? a.moving };
  }

  isZoneAreaOpen(zoneId: string): boolean {
    const id = this.mapZoneIdOf(zoneId);
    const rect = id ? this.map?.zone(id)?.rect : undefined;
    if (!this.map || !rect) return false;
    const x = rect.tx + rect.tw / 2;
    const y = rect.ty + rect.th / 2;
    return !this.map.areas.some(
      ({ bounds, unlocked }) =>
        !unlocked &&
        x >= bounds.tx &&
        x < bounds.tx + bounds.tw &&
        y >= bounds.ty &&
        y < bounds.ty + bounds.th,
    );
  }

  walkToZone(zoneId: string): boolean {
    if (this.selfZoneId === zoneId) return true;
    const id = this.mapZoneIdOf(zoneId);
    const rect = id ? this.map?.zone(id)?.rect : undefined;
    if (!rect) return false;
    return this.walkTo({ x: (rect.tx + rect.tw / 2) * TILE_PX, y: (rect.ty + rect.th / 2) * TILE_PX });
  }

  private mapZoneIdOf(snapshotZoneId: string | null): string | null {
    if (snapshotZoneId === null) return null;
    const mapKey = this.zones.get(snapshotZoneId)?.mapKey;
    return this.map?.zones.find((m) => m.mapKey === mapKey)?.zoneId ?? null;
  }

  private entryVerdict(mapZoneId: string, self = true) {
    const mapKey = this.map?.zones.find((m) => m.zoneId === mapZoneId)?.mapKey;
    const z = mapKey === undefined ? undefined : [...this.zones.values()].find((v) => v.mapKey === mapKey);
    if (!z) return { allow: true } as const;
    const d = decideZoneEntry({
      role: self ? (this.role as "owner" | "admin" | "member" | "guest") : "guest",
      privacy: z.privacy as "open" | "private",
      hasZoneAccess: self && (this.zoneAccess === null || this.zoneAccess.includes(z.zoneId)),
      locked: z.locked,
      admitted: self && (this.admitted.get(z.zoneId) ?? 0) > this.localNow,
      liveInvitedOnlyMeetup: false,
      isLiveMeetupInvitee: false,
    });
    return d.allow
      ? ({ allow: true } as const)
      : ({ allow: false, reason: d.reason === "meetup_invited_only" ? "reserved" : d.reason } as const);
  }

  private syncDoorsAround(x: number, y: number, elevation: number): void {
    if (!this.map) return;
    const map = this.map;
    const subject = (px: number, py: number, level: number, self: boolean): ClientDoorSubject => ({
      x: px,
      y: py,
      elevation: level,
      zoneId: zoneAtFoot(map, px, py),
      self,
    });
    const subjects = [subject(x, y, elevation, true)];
    for (const a of this.avatars.values())
      if (a.shortId !== this.selfShortId) subjects.push(subject(a.toX, a.toY, a.elevation, false));
    syncDoors(map, subjects, { gates: this.doorGates, hooks: this.doorHooks, now: this.localNow });
  }

  isDoorOpen(doorKey: string): boolean {
    return this.map?.isDoorOpen(doorKey) ?? false;
  }

  placedItemShapes() {
    const items = [...this.placedPurchases.values()].filter((item) => item.spaceItemId !== this.liftedItemId);
    return {
      blocking: items.flatMap(placedItemColliders),
      triggers: [...items, ...this.builtinNoteBoards].flatMap((item) =>
        spaceItemInteractables(item).flatMap((interactable) => interactable.shapes),
      ),
    };
  }

  nearbyInteractables(now: number): NearbyInteractable[] {
    const me = this.self;
    if (!this.map || !me) return [];
    const { x, y } = this.positionOf(me, now);
    const elevation = this.elevationOf(me);
    const items = nearbyInteractables(this.map.interactables, x, y, MAX_NEARBY_INTERACTABLES, elevation);
    for (const item of [...this.placedPurchases.values(), ...this.builtinNoteBoards])
      items.push(...nearbyInteractables(spaceItemInteractables(item), x, y, 1, elevation));
    const radio = this.coffeeRadio;
    if (this.role !== "guest" && radio && this.radioAction) {
      const feet = { x, y, zoneId: me.zoneId, elevation };
      if (coffeeRadioReaches(radio, feet, coffeeRadioDrawnReach()))
        items.push({ ...this.radioAction, distancePx: coffeeRadioDistance(radio, feet) });
    }
    return items.sort((a, b) => a.distancePx - b.distancePx).slice(0, MAX_NEARBY_INTERACTABLES);
  }

  lockedDoorNearSelf(now: number): LockedDoorNear | null {
    const me = this.self;
    if (!this.map || !me) return null;
    const zone = me.zoneId === null ? undefined : this.zones.get(me.zoneId);
    if (!zone?.locked) return null;
    const { x, y } = this.positionOf(me, now);
    return lockedDoorNear(
      this.map.doors,
      x,
      y,
      this.elevationOf(me),
      (zoneKey) => zoneKey === zone.mapKey,
      zone.mapKey,
    );
  }

  get self(): AvatarView | undefined {
    return this.avatars.get(this.selfShortId);
  }

  get selfZoneId(): string | null {
    return this.self?.zoneId ?? null;
  }

  liveMeetupIn(zoneId: string): ActiveMeetup | undefined {
    for (const meetup of this.activeMeetups.values()) if (meetup.zoneId === zoneId) return meetup;
    return undefined;
  }

  liveEventTitle(zoneId: string): string | null {
    const meetup = this.liveMeetupIn(zoneId);
    return meetup ? (meetup.title ?? PRIVATE_EVENT_TITLE) : null;
  }

  liveEventTime(zoneId: string): string | null {
    const meetup = this.liveMeetupIn(zoneId);
    return meetup && meetup.title === null ? timeRange(meetup, this.timeZone) : null;
  }

  byUser(userId: string): AvatarView | undefined {
    for (const a of this.avatars.values()) if (a.userId === userId) return a;
    return undefined;
  }

  apply(msg: ServerMessage, now: number): Change {
    switch (msg.type) {
      case "npc:state":
        this.npcs.set(msg.npcKey ?? "may", msg);
        return "state";
      case "table_tennis:tables_changed":
        this.liveTables = new Set(msg.tableKeys);
        return "state";
      case "space:snapshot": {
        this.npcs.clear();
        this.liveTables = new Set();
        this.autoWalk.cancel();
        this.clearMapPings();
        this.selfUserId = msg.self.userId;
        this.selfShortId = msg.self.shortId;
        this.role = msg.self.role;
        this.placedPurchases.clear();
        for (const item of msg.spaceItems) {
          if (isEditableItem(item) && !item.stored) this.placedPurchases.set(item.spaceItemId, item);
        }
        this.builtinNoteBoards = msg.spaceItems.filter(
          (item) => item.builtin && item.function === "note_board" && !item.stored,
        );
        this.syncColliders();
        this.coffeeRadio =
          msg.spaceItems.find((item) => item.builtin && item.function === "radio" && !item.stored) ?? null;
        this.radioAction = this.coffeeRadio
          ? {
              interactable: {
                interactableKey: this.coffeeRadio.spaceItemId,
                function: "radio",
                spaceItemId: this.coffeeRadio.spaceItemId,
                shapes: [],
              },
              distancePx: 0,
            }
          : null;
        this.clock.reset(msg.t, msg.tick);
        this.lead.reset();
        this.recordingPrompt = null;
        this.recorders.clear();
        for (const recorder of msg.recorders ?? []) this.recorders.set(recorder.spaceItemId, recorder);
        this.avatars.clear();
        this.bubbles.clear();
        this.emotes.clear();
        for (const av of msg.avatars) this.avatars.set(av.shortId, viewOf(av, now));
        this.zones.clear();
        for (const z of msg.zones) this.zones.set(z.zoneId, { ...z });
        this.activeMeetups.clear();
        for (const meetup of msg.activeMeetups) this.activeMeetups.set(meetup.meetupId, meetup);
        this.knocks = [];
        this.blocked = null;
        this.myKnock = null;
        this.ready = true;
        this.admitted.clear();
        this.localNow = now;
        this.areas = msg.areas.map((area) => ({ ...area }));
        this.areaUnlockedAt = null;
        this.zoneAccess = msg.zoneAccess ?? null;
        this.syncAreas();
        const me = this.self;
        if (me) this.predictor?.reset(me.toX, me.toY, this.mapZoneIdOf(me.zoneId), now, me.elevation);
        return "state";
      }
      case "item:placed": {
        const { spaceItem } = msg;
        return this.addPlacedItem(spaceItem) ? "state" : "none";
      }
      case "item:moved": {
        const moved = this.placedPurchases.get(msg.spaceItemId);
        if (!moved) return "none";
        const { tx, ty, dir, zoneId } = msg;
        this.addPlacedItem({ ...moved, tx, ty, dir, zoneId });
        return "state";
      }
      case "item:removed":
        return this.removePlacedItem(msg.spaceItemId) ? "state" : "none";
      case "item:state_changed": {
        if (this.coffeeRadio?.spaceItemId !== msg.spaceItemId || msg.state.function !== "radio")
          return "none";
        this.coffeeRadio = { ...this.coffeeRadio, state: msg.state };
        return "state";
      }
      case "avatars:delta": {
        this.clock.recordTick(msg.t, msg.tick);
        for (const [shortId, x, y, elevation, state] of msg.avatars) {
          const a = this.avatars.get(shortId);
          if (!a) continue;
          if (shortId === this.selfShortId && Math.hypot(x - a.toX, y - a.toY) > SNAP_DISTANCE_PX)
            this.unstuck();
          const dir = dirFromState(state);
          const moving = (state & 4) !== 0;
          retarget(a, x, y, now, { dir, moving, elevation });
          a.elevation = elevation;
          if (shortId === this.selfShortId)
            this.predictor?.reconcile(x, y, msg.tick, this.mapZoneIdOf(a.zoneId), now, elevation);
          a.dir = dir;
          a.moving = moving;
        }
        return "positions";
      }
      case "avatar:joined": {
        this.avatars.set(msg.avatar.shortId, viewOf(msg.avatar, now));
        return "state";
      }
      case "avatar:left": {
        const gone = this.avatars.get(msg.shortId);
        if (gone) {
          this.bubbles.delete(gone.userId);
          this.emotes.delete(gone.userId);
        }
        for (const [npcKey, npc] of this.npcs) {
          if (npc.userId === msg.userId) this.npcs.delete(npcKey);
        }
        this.avatars.delete(msg.shortId);
        return "state";
      }
      case "avatar:look_changed": {
        const a = this.byUser(msg.userId);
        if (a) a.look = msg.look;
        return "state";
      }
      case "presence:changed": {
        const a = this.byUser(msg.userId);
        if (a) a.presence = msg.presence;
        return "state";
      }
      case "media:publishing_changed": {
        const a = this.byUser(msg.userId);
        if (a) a.publishing = msg.publishing;
        return "none";
      }
      case "map_ping:shown":
        this.mapPingBuffer.show(msg, this.selfZoneId, this.estimatedServerNow(now, Date.now()));
        return "none";
      case "zone:entered": {
        const a = this.byUser(msg.userId);
        if (a) a.zoneId = msg.zoneId;
        if (msg.userId === this.selfUserId) {
          this.clearMapPings();
          this.blocked = null;
          const zone = this.zones.get(msg.zoneId);
          if (zone && msg.context) zone.zoneRhythm = msg.context.zoneRhythm;
          if (this.recordingPrompt?.zoneId === msg.zoneId) this.recordingPrompt = null;
          if (this.myKnock?.zoneId === msg.zoneId) this.myKnock = null;
          const pending = msg.context?.pendingKnockUserIds ?? [];
          for (const userId of pending) {
            if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === userId))
              this.knocks.push({
                zoneId: msg.zoneId,
                userId,
                displayName: this.byUser(userId)?.displayName ?? "Một người",
                expiresAt: msg.t + 60_000,
              });
          }
        }
        return "state";
      }
      case "zone:left": {
        const a = this.byUser(msg.userId);
        if (a && a.zoneId === msg.zoneId) a.zoneId = null;
        if (msg.userId === this.selfUserId) {
          this.clearMapPings();
          this.knocks = [];
          if (this.recordingPrompt?.zoneId === msg.zoneId) this.recordingPrompt = null;
        }
        return "state";
      }
      case "zone:locked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = true;
          z.lockedBy = msg.byUserId;
        }
        return "state";
      }
      case "zone:unlocked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = false;
          z.lockedBy = null;
        }
        return "state";
      }
      case "meetup:started": {
        this.activeMeetups.set(msg.meetup.meetupId, msg.meetup);
        return "state";
      }
      case "meetup:ended": {
        this.activeMeetups.delete(msg.meetupId);
        return "state";
      }
      case "rhythm:state": {
        const z = this.zones.get(msg.zoneId);
        if (z) z.zoneRhythm = msg.zoneRhythm;
        return "state";
      }
      case "area:unlocked": {
        const area = this.areas.find((x) => x.areaKey === msg.areaKey);
        if (!area || area.state === "unlocked") return "none";
        area.state = "unlocked";
        this.areaUnlockedAt = now;
        this.syncAreas();
        return "state";
      }
      case "zone:access_changed": {
        this.zoneAccess = msg.zoneIds;
        return "state";
      }
      case "zone:configured": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.name = msg.name;
          z.privacy = msg.privacy;
          z.mode = msg.mode;
        }
        return "state";
      }
      case "recorder:state": {
        const { spaceItemId, zoneId, recording } = msg;
        const previous = this.recorders.get(spaceItemId);
        if (!recording && this.blocked?.zoneId === zoneId && this.blocked.reason === "recording")
          this.blocked = null;
        if (recording) this.recorders.set(spaceItemId, { spaceItemId, zoneId, recording });
        else this.recorders.delete(spaceItemId);
        if (
          this.recordingPrompt?.spaceItemId === spaceItemId &&
          (this.recordingPrompt.recordingId !== recording?.recordingId ||
            (previous?.recording.status === "pending" && recording.status === "recording"))
        )
          this.recordingPrompt = null;
        return "state";
      }
      case "recorder:consent_requested": {
        const current = this.recorders.get(msg.spaceItemId);
        if (
          msg.expiresAt <= msg.t ||
          (current && (current.recording.recordingId !== msg.recordingId || current.zoneId !== msg.zoneId))
        )
          return "none";
        if (msg.byUserId === this.selfUserId && current?.recording.status !== "recording") return "none";
        this.recordingPrompt = msg;
        return "state";
      }
      case "zone:blocked": {
        this.autoWalk.cancel();
        this.blocked = { zoneId: msg.zoneId, reason: msg.reason, canKnock: msg.canKnock, at: now };
        return "state";
      }
      case "zone:knocked": {
        if (msg.userId === this.selfUserId) {
          this.myKnock = { zoneId: msg.zoneId, status: "pending" };
        } else if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === msg.userId)) {
          this.knocks.push({
            zoneId: msg.zoneId,
            userId: msg.userId,
            displayName: msg.displayName,
            expiresAt: msg.expiresAt,
          });
        }
        return "state";
      }
      case "zone:knock_answered": {
        this.knocks = this.knocks.filter((k) => !(k.zoneId === msg.zoneId && k.userId === msg.userId));
        if (msg.userId === this.selfUserId && this.myKnock?.zoneId === msg.zoneId)
          this.myKnock = { zoneId: msg.zoneId, status: msg.outcome };
        if (msg.userId === this.selfUserId && msg.outcome === "accepted")
          this.admitted.set(msg.zoneId, now + KNOCK_ADMIT_TTL_MS);
        return "state";
      }
      case "thanks:given": {
        this.emotes.set(msg.fromUserId, { key: "heart", at: now });
        this.emotes.set(msg.toUserId, { key: "heart", at: now });
        return "none";
      }
      case "emote:shown": {
        if (isEmoteKey(msg.emoteKey)) this.emotes.set(msg.userId, { key: msg.emoteKey, at: now });
        return "none";
      }
      case "chat:message": {
        const m = msg.chatMessage;
        const fresh = !this.chat.some((c) => c.chatMessageId === m.chatMessageId);
        this.pushChat(m);
        if (m.senderId === this.selfUserId) {
          const idx = this.pendingChat.findIndex(
            (p) =>
              p.channel === m.channel &&
              p.zoneId === m.zoneId &&
              p.text === m.text &&
              p.fileIds.length === m.fileIds.length &&
              p.fileIds.every((id, index) => id === m.fileIds[index]) &&
              p.chatImageIds.length === m.chatImageIds.length &&
              p.chatImageIds.every((id, index) => id === m.chatImageIds[index]),
          );
          if (idx !== -1) this.pendingChat = this.pendingChat.filter((_, i) => i !== idx);
        }
        if (fresh && (m.channel === "space" || m.channel === "zone") && m.text.length > 0)
          this.bubbles.set(m.senderId, { chatMessageId: m.chatMessageId, text: m.text, at: now });
        return "state";
      }
      case "chat:history": {
        const last = msg.chatMessages.at(-1);
        if (last) this.lastChatBeforeEntry.set(msg.zoneId, last.chatMessageId);
        else this.lastChatBeforeEntry.delete(msg.zoneId);
        for (const m of msg.chatMessages) this.pushChat(m);
        return "state";
      }
      case "chat:removed": {
        this.chat = this.chat.filter((m) => m.chatMessageId !== msg.chatMessageId);
        this.removedChatIds.add(msg.chatMessageId);
        if (this.removedChatIds.size > MAX_REMOVED_CHAT_IDS) {
          const oldest = this.removedChatIds.values().next().value;
          if (oldest !== undefined) this.removedChatIds.delete(oldest);
        }
        for (const [userId, bubble] of this.bubbles)
          if (bubble.chatMessageId === msg.chatMessageId) this.bubbles.delete(userId);
        return "state";
      }
      case "message:acked": {
        const pending = this.pendingChat.find((p) => p.clientMsgId === msg.clientMsgId);
        if (!pending) return "none";
        this.pendingChat = this.pendingChat.filter((p) => p.clientMsgId !== msg.clientMsgId);
        if (this.lastRejected?.refType === "chat:send") this.lastRejected = null;
        if (msg.refId && !this.chat.some((c) => c.chatMessageId === msg.refId)) {
          this.pushChat({
            chatMessageId: msg.refId,
            channel: pending.channel,
            spaceId: "",
            zoneId: pending.zoneId,
            senderId: pending.senderId,
            toUserId: null,
            text: pending.text,
            mentions: [...pending.mentions],
            mentionAll: pending.mentionAll,
            fileIds: [...pending.fileIds],
            chatImageIds: [...pending.chatImageIds],
            t: msg.t,
          });
        }
        return "state";
      }
      case "message:rejected": {
        if (msg.clientMsgId) {
          this.pendingChat = this.pendingChat.map((pending) =>
            pending.clientMsgId === msg.clientMsgId ? { ...pending, status: "rejected" } : pending,
          );
        }
        this.lastRejected = {
          refType: msg.refType,
          code: msg.code,
          detail: msg.detail,
          retryAfterMs: msg.retryAfterMs,
        };
        return "state";
      }
      default:
        return "none";
    }
  }

  private pushChat(m: RtChatMessage): void {
    if (this.chat.some((c) => c.chatMessageId === m.chatMessageId)) return;
    this.chat.push(m);
    if (this.chat.length > MAX_CHAT) this.chat = this.chat.slice(-MAX_CHAT);
  }
}
