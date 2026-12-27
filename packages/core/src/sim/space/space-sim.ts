import type { ClientMessage } from "@xom/protocol/realtime";
import type { MentionMember } from "#src/rules/chat-mentions.ts";
import { isEmoteKey } from "#src/rules/emote.ts";
import { focusCheckPending, type Rhythm } from "#src/rules/focus.ts";
import { isEditableItem, placedItemColliders } from "#src/rules/item-placement.ts";
import { can } from "#src/rules/permissions.ts";
import type { Role, ZonePrivacy } from "#src/rules/zone.ts";
import { bufferMove, clearInputs, consumeInputStats } from "#src/sim/avatar/avatar-inputs.ts";
import { disconnect, join, leave } from "#src/sim/avatar/avatar-lifecycle.ts";
import { setLook } from "#src/sim/avatar/avatar-look.ts";
import { setActivity, setPresence, setPublishing } from "#src/sim/avatar/avatar-presence.ts";
import { stepOffShapes } from "#src/sim/avatar/avatar-step-off.ts";
import { unstuck as unstuckAvatar } from "#src/sim/avatar/avatar-unstuck.ts";
import { builtInDoorGates } from "#src/sim/door/door-gates.ts";
import {
  confirmFocusCheck,
  replaceFocusSession,
  setShowFocusing,
  startFocusSession,
  stopFocusSession,
  transferFocusTracker,
} from "#src/sim/focus/sim-focus.ts";
import { createMap, type MapZoneData, type SimMap, TILE_PX, type ZoneMode } from "#src/sim/map.ts";
import { answerRecording, type RecorderItem, requestRecording } from "#src/sim/recorder/recorder-ask.ts";
import { finishRecording, recordingStarted, stopRecording } from "#src/sim/recorder/recorder-run.ts";
import { recordingById } from "#src/sim/recorder/recorder-types.ts";
import { TableTennis } from "#src/sim/table-tennis/table-tennis.ts";
import { setRole, setZoneAccess } from "#src/sim/zone/zone-access.ts";
import { removeChat, seedZoneHistory, sendChat } from "#src/sim/zone/zone-chat.ts";
import { entryVerdict } from "#src/sim/zone/zone-entry.ts";
import { answerKnock, cancelKnock, knock, pendingKnockUserIds } from "#src/sim/zone/zone-knock.ts";
import { lockZone, unlockZone } from "#src/sim/zone/zone-lock.ts";
import { advanceMeetups } from "#src/sim/zone/zone-meetup.ts";
import { occupantsOf } from "#src/sim/zone/zone-occupants.ts";
import {
  joinZoneRhythm,
  leaveZoneRhythm,
  restoreZoneRhythm,
  startZoneRhythm,
  stopZoneRhythm,
  type ZoneRhythmKind,
} from "#src/sim/zone/zone-rhythm.ts";
import { configureZone, unlockArea } from "#src/sim/zone/zone-settings.ts";
import { emptyResult, reject } from "./sim-replies.ts";
import {
  type Activity,
  type ChatMessage,
  type DoorAvatar,
  type InputStats,
  type JoinParams,
  type Look,
  type MoveInput,
  type Msg,
  PROXIMITY_ON_TILES,
  type PresenceStateValue,
  type SimResult,
  type SimState,
  type SpaceSimOptions,
  type ZoneReservation,
  type ZoneRuntime,
} from "./sim-types.ts";
import { buildSnapshot, toAvatarDto } from "./space-snapshot.ts";
import { runTick } from "./space-tick.ts";

export type { RecorderItem } from "#src/sim/recorder/recorder-ask.ts";
export { isRecordingFact, type RecordingFact } from "#src/sim/recorder/recorder-types.ts";
export {
  type DoorAvatar,
  GRACE_MS,
  type InputStats,
  type JoinParams,
  KNOCK_CANCEL_DISTANCE_PX,
  KNOCK_MAX_DISTANCE_PX,
  type MoveInput,
  type Outgoing,
  PROXIMITY_OFF_TILES,
  PROXIMITY_ON_TILES,
  type SimFact,
  type SimResult,
  SPAWN_JITTER_TILES,
  type SpaceSimOptions,
  type Target,
  ZONE_BLOCKED_INTERVAL_MS,
  type ZoneReservation,
  type ZoneRuntime,
} from "./sim-types.ts";

export class SpaceSim {
  readonly spaceId: string;
  readonly map: SimMap;
  private readonly state: SimState;
  private readonly tableTennis: TableTennis;

  constructor(opts: SpaceSimOptions) {
    this.spaceId = opts.spaceId;
    this.map = createMap(opts.map);
    this.tableTennis = new TableTennis(this.map, opts.newId);
    for (const item of opts.spaceItems ?? [])
      this.map.addColliders(item.spaceItemId, placedItemColliders(item));
    const zones = new Map<string, ZoneRuntime>();
    const occupants = new Map<string, Set<string>>();
    for (const z of this.map.zones) {
      zones.set(z.zoneId, {
        zoneId: z.zoneId,
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        mode: z.mode,
        locked: false,
        lockedBy: null,
      });
      occupants.set(z.zoneId, new Set());
    }
    this.state = {
      spaceId: opts.spaceId,
      map: this.map,
      newId: opts.newId,
      random: opts.random,
      spaceLevel: opts.spaceLevel ?? 1,
      spaceItems: opts.spaceItems ?? [],
      activeMeetups: [],
      reservations: [],
      tickNo: 0,
      lastTickAt: null,
      avatars: new Map(),
      freedShortIds: [],
      nextShortId: 0,
      zones,
      occupants,
      knockHistory: new Map(),
      activeKnocks: new Map(),
      zoneChat: new Map(),
      chatSentAt: new Map(),
      unstuckAt: new Map(),
      dirtyPresence: new Set(),
      focusTrackers: new Map(),
      zoneRhythms: new Map(),
      recordings: new Map(),
      doorGates: [
        ...builtInDoorGates<DoorAvatar>(this.map, (av, zoneId, now) =>
          entryVerdict(this.state, av, zoneId, now),
        ),
        ...(opts.doorGates ?? []),
      ],
      doorHooks: opts.doorHooks,
    };
  }

  setSpaceLevel(spaceLevel: number, now: number): SimResult {
    if (spaceLevel !== 2 && spaceLevel !== 3 && spaceLevel !== 4) return emptyResult();
    if (spaceLevel <= this.state.spaceLevel) return emptyResult();
    this.state.spaceLevel = spaceLevel;
    return {
      out: [{ to: { kind: "space" }, message: { type: "space:level_changed", spaceLevel, t: now } }],
      facts: [],
    };
  }

  get currentTick(): number {
    return this.state.tickNo;
  }

  itemOf(spaceItemId: string): Msg<"space:snapshot">["spaceItems"][number] | undefined {
    return this.state.spaceItems.find((item) => item.spaceItemId === spaceItemId);
  }

  placeItem(spaceItem: Msg<"item:placed">["spaceItem"], now: number): SimResult {
    if (spaceItem.stored || this.itemOf(spaceItem.spaceItemId)) return emptyResult();
    this.state.spaceItems.push(spaceItem);
    const colliders = placedItemColliders(spaceItem);
    this.map.addColliders(spaceItem.spaceItemId, colliders);
    stepOffShapes(this.state, colliders);
    return {
      out: [{ to: { kind: "space" }, message: { type: "item:placed", spaceItem, t: now } }],
      facts: [],
    };
  }

  moveItem(spaceItem: Msg<"item:placed">["spaceItem"], now: number): SimResult {
    const index = this.state.spaceItems.findIndex((item) => item.spaceItemId === spaceItem.spaceItemId);
    const { tx, ty, dir, zoneId, spaceItemId } = spaceItem;
    if (index < 0 || tx === null || ty === null) return this.placeItem(spaceItem, now);
    this.state.spaceItems[index] = spaceItem;
    const colliders = placedItemColliders(spaceItem);
    this.map.addColliders(spaceItemId, colliders);
    stepOffShapes(this.state, colliders);
    return {
      out: [
        { to: { kind: "space" }, message: { type: "item:moved", spaceItemId, tx, ty, dir, zoneId, t: now } },
      ],
      facts: [],
    };
  }

  removeItem(spaceItemId: string, now: number): SimResult {
    const index = this.state.spaceItems.findIndex((item) => item.spaceItemId === spaceItemId);
    if (index >= 0) this.state.spaceItems.splice(index, 1);
    this.map.addColliders(spaceItemId, []);
    return {
      out: [{ to: { kind: "space" }, message: { type: "item:removed", spaceItemId, t: now } }],
      facts: [],
    };
  }

  syncItems(saved: readonly Msg<"item:placed">["spaceItem"][], now: number): SimResult {
    const kept = new Set(saved.map((item) => item.spaceItemId));
    const gone = this.state.spaceItems.filter((item) => isEditableItem(item) && !kept.has(item.spaceItemId));
    const results = gone.map((item) => this.removeItem(item.spaceItemId, now));
    for (const item of saved) {
      const known = this.itemOf(item.spaceItemId);
      if (!known) results.push(this.placeItem(item, now));
      else if (known.tx !== item.tx || known.ty !== item.ty) results.push(this.moveItem(item, now));
    }
    return { out: results.flatMap((result) => result.out), facts: results.flatMap((result) => result.facts) };
  }

  hasAvatar(userId: string): boolean {
    return this.state.avatars.has(userId);
  }

  get avatarCount(): number {
    return this.state.avatars.size;
  }

  avatarOf(userId: string): Msg<"avatar:joined">["avatar"] | undefined {
    const av = this.state.avatars.get(userId);
    return av ? toAvatarDto(av) : undefined;
  }

  roleOf(userId: string): Role | undefined {
    return this.state.avatars.get(userId)?.role;
  }

  zoneState(zoneId: string): ZoneRuntime | undefined {
    const z = this.state.zones.get(zoneId);
    return z ? { ...z } : undefined;
  }

  occupantsOf(zoneId: string): string[] {
    return occupantsOf(this.state, zoneId);
  }

  lobbyOccupants(): string[] {
    const ids: string[] = [];
    for (const [userId, avatar] of this.state.avatars) if (avatar.zoneId === null) ids.push(userId);
    return ids;
  }

  pendingKnockUserIds(zoneId: string): string[] {
    return pendingKnockUserIds(this.state, zoneId);
  }

  nearbyUserIds(userId: string, radiusTiles = PROXIMITY_ON_TILES): string[] {
    const me = this.state.avatars.get(userId);
    if (!me) return [];
    const r = radiusTiles * TILE_PX;
    const ids: string[] = [];
    for (const o of this.state.avatars.values())
      if (o !== me && Math.hypot(o.x - me.x, o.y - me.y) <= r) ids.push(o.userId);
    return ids;
  }

  setReservations(reservations: readonly ZoneReservation[], now: number): SimResult {
    this.state.reservations = reservations;
    return advanceMeetups(this.state, now);
  }

  canEnterZone(userId: string, zoneId: string, now: number) {
    const av = this.state.avatars.get(userId);
    return av ? entryVerdict(this.state, av, zoneId, now) : undefined;
  }

  join(p: JoinParams, now: number): SimResult {
    const r = join(this.state, p, now);
    if (p.isVisitor || p.role === "guest") this.tableTennis.leave(p.userId, r);
    else this.tableTennis.resume(p.userId, now, r);
    return r;
  }

  leave(userId: string, now: number): SimResult {
    return this.tableTennis.leave(userId, leave(this.state, userId, now));
  }

  disconnect(userId: string, now: number): SimResult {
    const r = disconnect(this.state, userId, now);
    this.tableTennis.disconnect(userId, now, r);
    return r;
  }

  snapshot(userId: string, now: number, resumed = false): Msg<"space:snapshot"> {
    return buildSnapshot(this.state, userId, now, resumed);
  }

  handle(userId: string, msg: ClientMessage, now: number): SimResult {
    switch (msg.type) {
      case "avatar:move":
        return this.move(userId, msg, now);
      case "avatar:unstuck":
        return this.unstuck(userId, msg.clientMsgId, now);
      case "presence:set":
        return this.setPresence(userId, msg.state);
      case "emote:send":
        return this.emote(userId, msg.emoteKey, now);
      case "media:set_publishing":
        return setPublishing(this.state, userId, msg.publishing, now);
      case "zone:lock":
        return this.lockZone(userId, msg.clientMsgId, now);
      case "zone:unlock":
        return this.unlockZone(userId, msg.clientMsgId, now, msg.zoneId);
      case "zone:knock":
        return this.knock(userId, msg, now);
      case "zone:cancel_knock":
        return this.cancelKnock(userId, msg.zoneId, now);
      case "zone:answer":
        return this.answerKnock(userId, msg, now);
      case "chat:send":
        return this.sendChat(userId, msg, now);
      case "focus:start":
        return this.startFocus(userId, msg, now);
      case "focus:stop":
        return this.stopFocus(userId, msg.clientMsgId, now);
      case "focus:confirm":
        return this.confirmFocus(userId, msg, now);
      case "rhythm:start":
        return this.startRhythm(userId, msg, now);
      case "rhythm:stop":
        return this.stopRhythm(userId, msg.clientMsgId, now);
      case "rhythm:join":
        return this.joinRhythm(userId, msg.clientMsgId, now);
      case "rhythm:leave":
        return this.leaveRhythm(userId, msg.clientMsgId, now);
      case "recorder:consent":
        return answerRecording(this.state, userId, msg, now);
      case "recorder:stop":
        return stopRecording(this.state, userId, msg, now);
      case "space:leave":
        return this.leave(userId, now);
      case "table_tennis:join": {
        const avatar = this.state.avatars.get(userId);
        const r = this.tableTennis.join(avatar, userId, msg.tableKey, now);
        if (avatar && this.tableTennis.has(userId)) clearInputs(avatar);
        return r;
      }
      case "table_tennis:aim":
        return this.tableTennis.aim(userId, msg.matchId, msg.x);
      case "table_tennis:swing":
        return this.tableTennis.swing(userId, msg.matchId, msg.spin, now);
      case "table_tennis:rematch":
        return this.tableTennis.rematch(userId, msg.matchId, now);
      case "table_tennis:leave":
        return this.tableTennis.leave(userId, emptyResult(), msg.matchId);
      default:
        return emptyResult();
    }
  }

  move(userId: string, input: MoveInput, now: number): SimResult {
    if (this.tableTennis.has(userId)) return emptyResult();
    return bufferMove(this.state, userId, input, now);
  }

  unstuck(userId: string, clientMsgId: string, now: number): SimResult {
    return unstuckAvatar(this.state, userId, clientMsgId, now);
  }

  hasTableTennisSeat(userId: string): boolean {
    return this.tableTennis.has(userId);
  }

  consumeInputStats(userId: string): InputStats {
    return consumeInputStats(this.state, userId);
  }

  tick(now: number): SimResult {
    const r = runTick(this.state, now);
    this.tableTennis.tick(now, r);
    return r;
  }

  configureZone(
    zoneId: string,
    patch: { name: string; privacy: MapZoneData["privacy"]; mode: ZoneMode },
    now: number,
  ): SimResult {
    return configureZone(this.state, zoneId, patch, now);
  }

  unlockArea(areaKey: string, questId: string | null, now: number): SimResult {
    return unlockArea(this.state, areaKey, questId, now);
  }

  setZoneAccess(userId: string, zoneIds: readonly string[], now: number): SimResult {
    return setZoneAccess(this.state, userId, zoneIds, now);
  }

  setLook(userId: string, look: Look, now: number): SimResult {
    return setLook(this.state, userId, look, now);
  }

  setShowFocusing(userId: string, showFocusing: boolean): SimResult {
    return setShowFocusing(this.state, userId, showFocusing);
  }

  setRole(userId: string, role: Role, now: number): SimResult {
    const r = setRole(this.state, userId, role, now);
    return role === "guest" ? this.tableTennis.leave(userId, r) : r;
  }

  lockZone(userId: string, clientMsgId: string, now: number): SimResult {
    return lockZone(this.state, userId, clientMsgId, now);
  }

  unlockZone(userId: string, clientMsgId: string, now: number, zoneId?: string): SimResult {
    return unlockZone(this.state, userId, clientMsgId, now, zoneId);
  }

  knock(userId: string, m: { clientMsgId: string; zoneId: string }, now: number): SimResult {
    return knock(this.state, userId, m, now);
  }

  cancelKnock(userId: string, zoneId: string, now: number): SimResult {
    return cancelKnock(this.state, userId, zoneId, now);
  }

  answerKnock(
    userId: string,
    m: { clientMsgId: string; userId: string; accept: boolean },
    now: number,
  ): SimResult {
    return answerKnock(this.state, userId, m, now);
  }

  requestRecording(
    userId: string,
    m: { clientMsgId: string; spaceItemId: string },
    item: RecorderItem | null,
    now: number,
  ): SimResult {
    return requestRecording(this.state, userId, m, item, now);
  }

  hasRecording(recordingId: string): boolean {
    return recordingById(this.state, recordingId) !== undefined;
  }

  recordingStartCancellation(recordingId: string) {
    return recordingById(this.state, recordingId)?.startCancellation ?? null;
  }

  recordingDeclinerUserIds(recordingId: string): string[] {
    const rec = recordingById(this.state, recordingId);
    return rec ? [...rec.answers].flatMap(([userId, accepted]) => (accepted ? [] : [userId])) : [];
  }

  recordingStarted(
    recordingId: string,
    started: { egressId: string; startedAt: number },
    now: number,
  ): SimResult {
    return recordingStarted(this.state, recordingId, started, now);
  }

  finishRecording(
    recordingId: string,
    reason: NonNullable<Msg<"recorder:state">["reason"]>,
    now: number,
  ): SimResult {
    return finishRecording(this.state, recordingId, reason, now);
  }

  setPresence(userId: string, state: Exclude<PresenceStateValue, "offline">): SimResult {
    return setPresence(this.state, userId, state);
  }

  setActivity(userId: string, activity: Activity): SimResult {
    return setActivity(this.state, userId, activity);
  }

  emote(userId: string, emoteKey: string, now: number): SimResult {
    const r = emptyResult();
    if (!this.state.avatars.has(userId)) return r;
    if (!isEmoteKey(emoteKey)) return reject(r, userId, "emote:send", { code: "validation_failed" });
    r.out.push({ to: { kind: "space" }, message: { type: "emote:shown", userId, emoteKey, t: now } });
    return r;
  }

  seedZoneHistory(zoneId: string, messages: readonly ChatMessage[]): void {
    seedZoneHistory(this.state, zoneId, messages);
  }

  removeChat(
    m: { chatMessageId: string; channel: "space" | "zone"; zoneId: string | null },
    now: number,
  ): SimResult {
    return removeChat(this.state, m, now);
  }

  sendChat(
    userId: string,
    m: {
      clientMsgId: string;
      channel: ChatMessage["channel"];
      text: string;
      mentions?: readonly string[];
      mentionAll?: boolean;
      toUserId?: string;
      fileIds?: readonly string[];
      chatImageIds?: readonly string[];
    },
    now: number,
    mentionMembers?: ReadonlyMap<string, MentionMember>,
    mentionZonePrivacy?: ZonePrivacy,
  ): SimResult {
    return sendChat(this.state, userId, m, now, mentionMembers, mentionZonePrivacy);
  }

  hasActiveFocus(userId: string): boolean {
    return this.state.focusTrackers.has(userId);
  }

  activeFocusSessionId(userId: string): string | undefined {
    return this.state.focusTrackers.get(userId)?.focusSessionId;
  }

  isPendingFocusCheck(userId: string, focusSessionId: string, checkId: string): boolean {
    const tracker = this.state.focusTrackers.get(userId);
    return Boolean(
      tracker &&
        tracker.focusSessionId === focusSessionId &&
        focusCheckPending(tracker.state) &&
        tracker.pendingCheckId === checkId,
    );
  }

  hasAnyActiveFocus(): boolean {
    return this.state.focusTrackers.size > 0;
  }

  transferFocusTo(target: SpaceSim, userId: string, now: number) {
    return transferFocusTracker(this.state, target.state, userId, now);
  }

  canStartFocus(userId: string): boolean {
    const av = this.state.avatars.get(userId);
    return Boolean(av && !av.isVisitor);
  }

  canJoinRhythm(userId: string): boolean {
    const av = this.state.avatars.get(userId);
    return Boolean(av && !av.isVisitor && av.zoneId && this.state.zoneRhythms.has(av.zoneId));
  }

  canStartRhythm(userId: string): boolean {
    const av = this.state.avatars.get(userId);
    if (!av?.zoneId || this.state.zoneRhythms.has(av.zoneId)) return false;
    return can(av.role, "zone.rhythm_start", { inZone: true, isVisitor: av.isVisitor });
  }

  restoreRhythm(
    value: {
      zoneId: string;
      rhythm: ZoneRhythmKind;
      startedAt: number;
      startedBy: string;
      ttlMs: number | null;
    },
    now: number,
  ): void {
    restoreZoneRhythm(this.state, value, now);
  }

  zoneRhythmEmptySince(zoneId: string): number | null {
    return this.state.zoneRhythms.get(zoneId)?.emptySince ?? null;
  }

  startFocus(
    userId: string,
    m: { clientMsgId: string; rhythm: Rhythm; label?: string },
    now: number,
    sameConnection = false,
  ): SimResult {
    return startFocusSession(this.state, userId, m, now, sameConnection);
  }

  stopFocus(userId: string, clientMsgId: string, now: number): SimResult {
    return stopFocusSession(this.state, userId, clientMsgId, now);
  }

  confirmFocus(userId: string, m: { focusSessionId: string; checkId: string }, now: number): SimResult {
    return confirmFocusCheck(this.state, userId, m, now);
  }

  replaceFocus(userId: string, now: number): SimResult {
    return replaceFocusSession(this.state, userId, now);
  }

  startRhythm(userId: string, m: { clientMsgId: string; rhythm: ZoneRhythmKind }, now: number): SimResult {
    return startZoneRhythm(this.state, userId, m, now);
  }

  stopRhythm(userId: string, clientMsgId: string, now: number): SimResult {
    return stopZoneRhythm(this.state, userId, clientMsgId, now);
  }

  joinRhythm(userId: string, clientMsgId: string, now: number): SimResult {
    return joinZoneRhythm(this.state, userId, clientMsgId, now);
  }

  leaveRhythm(userId: string, clientMsgId: string, now: number): SimResult {
    return leaveZoneRhythm(this.state, userId, clientMsgId, now);
  }
}
