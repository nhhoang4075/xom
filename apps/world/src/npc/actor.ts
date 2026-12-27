import {
  AutoWalk,
  builtInDoorGates,
  coffeeRadioDrawnReach,
  coffeeRadioReaches,
  findPath,
  type PathPoint,
  PROXIMITY_ON_TILES,
  pathContext,
  pointInShape,
  type SimResult,
  type SpaceSim,
  shapeBounds,
  TILE_PX,
  zoneAtFoot,
} from "@xom/core/sim";
import type { ClientMessage, NpcKey, NpcReply, ServerMessage, TableTennisMatch } from "@xom/protocol";
import { createNpcAccess } from "./access.ts";
import { createNpcPaddle } from "./paddle.ts";
import { findNpcPlace } from "./place.ts";
import { createNpcWander, restDelayMs } from "./wander.ts";

type Player = NonNullable<ReturnType<SpaceSim["avatarOf"]>>;
type Snapshot = Extract<ServerMessage, { type: "space:snapshot" }>;
type ResidentMove = "follow_player" | "stop_following" | "go_to_place";

interface FollowNavigation {
  kind: "follow";
  memberId: string;
  startedAt: number;
  targetMovedAt: number;
  targetPosition: PathPoint;
  blockedAt?: number;
  plannedTarget: PathPoint;
}

interface PlaceNavigation {
  kind: "place";
  memberId: string;
  zoneId: string;
  destination: PathPoint;
  startedAt: number;
  arrivedAt?: number;
}

interface RadioNavigation {
  kind: "radio";
  memberId: string;
  spaceItemId: string;
  destination: PathPoint;
  expiresAt: number;
  resume: FollowNavigation | null;
  applying: boolean;
  apply: () => Promise<void>;
  resolve: (success: boolean) => void;
}

type Navigation = FollowNavigation | PlaceNavigation | RadioNavigation;

const radioReach = coffeeRadioDrawnReach();
const IDLE_CONVERSATION_MS = 90_000;

export function createNpcActor(
  sim: SpaceSim,
  userId: string,
  emit: (result: SimResult, now: number) => void,
  clock = Date.now,
  busyZones: ReadonlySet<string> = new Set(),
  npcKey: NpcKey = "may",
) {
  const { map } = sim;
  let routeProfile: Snapshot | undefined;
  const access = createNpcAccess(sim, clock, busyZones, () => routeProfile, npcKey);
  let previousBusy = new Set(busyZones);
  const gates = builtInDoorGates(map, (_, id) => access.entry(id));
  const table = map.interactables.find((item) => item.function === "table_tennis");
  const north = table?.shapes[0] && shapeBounds(table.shapes[0]);
  const target = north && { x: (north.left + north.right) / 2, y: (north.top + north.bottom) / 2 };
  const paddle = createNpcPaddle("north");
  const wander = createNpcWander(map, access.canVisit);
  const isStatic = npcKey === "an";
  const ids = new Set<string>();
  const walk = new AutoWalk({
    position: () => sim.avatarOf(userId) ?? null,
    context: () => {
      const subject = sim.avatarOf(userId);
      return subject ? pathContext({ map, gates, subject, entry: access.entry, now: clock() }) : null;
    },
  });
  let owner: string | null = null;
  const talkers = new Map<string, number>();
  let status: NpcReply["status"] = "idle";
  let match: TableTennisMatch | null = null;
  let deadline = 0;
  let nextStroll = clock() + 2000;
  let strollUntil = 0;
  let replan = false;
  let navigation: Navigation | null = null;

  function* others() {
    for (const id of ids) {
      if (id === userId) continue;
      const player = sim.avatarOf(id);
      if (player) yield player;
    }
  }

  function send(message: ClientMessage) {
    const now = clock();
    const result = sim.handle(userId, message, now);
    if (result.out.length || result.facts.length) emit(result, now);
  }

  function move(dx: number, dy: number) {
    send({ type: "avatar:move", tick: sim.currentTick + 1, dx, dy });
  }

  function rest() {
    nextStroll = clock() + restDelayMs();
  }

  function useMemberAccess(memberId?: string) {
    routeProfile = memberId && sim.avatarOf(memberId) ? sim.snapshot(memberId, clock()) : undefined;
    if (routeProfile) access.update(routeProfile);
  }

  function restingStatus() {
    return talkers.size ? "talking" : "idle";
  }

  function keepTalking(id: string) {
    talkers.set(id, clock() + IDLE_CONVERSATION_MS);
  }

  function playingWithOther(id: string) {
    return !!owner && owner !== id && (!!match || !navigation);
  }

  function reset(busy = false) {
    if (navigation?.kind === "radio") navigation.resolve(false);
    if (owner) talkers.delete(owner);
    match = null;
    owner = null;
    navigation = null;
    useMemberAccess();
    status = busy ? "busy" : restingStatus();
    deadline = busy ? clock() + 4000 : 0;
    walk.cancel();
    move(0, 0);
    rest();
  }

  function walkTo(point: PathPoint) {
    if (!access.canVisit(point) || !walk.walkTo(point)) return false;
    const end = walk.route().at(-1);
    if (end && Math.hypot(end.x - point.x, end.y - point.y) < TILE_PX / 2) return true;
    walk.cancel();
    return false;
  }

  function findZonePoint(memberId: string, zoneId: string): PathPoint | undefined {
    const zone = map.zone(zoneId);
    const subject = sim.avatarOf(userId);
    if (!zone || !subject || !sim.zoneState(zoneId)) return;
    useMemberAccess(memberId);
    const center = {
      x: ((zone.rect.tx * 2 + zone.rect.tw) * TILE_PX) / 2,
      y: ((zone.rect.ty * 2 + zone.rect.th) * TILE_PX) / 2,
    };
    const candidates: PathPoint[] = [];
    for (
      let y = zone.rect.ty * TILE_PX + TILE_PX / 2;
      y < (zone.rect.ty + zone.rect.th) * TILE_PX;
      y += TILE_PX
    ) {
      for (
        let x = zone.rect.tx * TILE_PX + TILE_PX / 2;
        x < (zone.rect.tx + zone.rect.tw) * TILE_PX;
        x += TILE_PX
      ) {
        if (zoneAtFoot(map, x, y) === zoneId) candidates.push({ x, y });
      }
    }
    candidates.sort(
      (a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y),
    );
    const context = pathContext({ map, gates, subject, entry: access.entry, now: clock() });
    for (const point of candidates) {
      if (!access.canVisit(point)) continue;
      const end = findPath(context, subject, point)?.at(-1);
      if (end && zoneAtFoot(map, end.x, end.y) === zoneId) return end;
    }
  }

  function findLobbyPoint(memberId: string): PathPoint | undefined {
    const subject = sim.avatarOf(userId);
    if (!subject) return;
    useMemberAccess(memberId);
    const context = pathContext({ map, gates, subject, entry: access.entry, now: clock() });
    for (const spawn of map.spawns) {
      const point = { x: (spawn.tx + 0.5) * TILE_PX, y: (spawn.ty + 0.5) * TILE_PX };
      if (zoneAtFoot(map, point.x, point.y) !== null || !access.canVisit(point)) continue;
      const end = findPath(context, subject, point)?.at(-1);
      if (end && zoneAtFoot(map, end.x, end.y) === null) return end;
    }
  }

  async function visitRadio(
    memberId: string,
    spaceItemId: string,
    apply: () => Promise<void>,
  ): Promise<boolean> {
    if (
      npcKey !== "may" ||
      match ||
      (owner && owner !== memberId) ||
      (navigation && (navigation.kind !== "follow" || navigation.memberId !== memberId)) ||
      (!navigation && status !== "idle" && status !== "talking") ||
      !canInteract(memberId)
    )
      return false;
    useMemberAccess(memberId);
    if (routeProfile?.self.role === "guest") return false;
    const self = sim.avatarOf(userId);
    const radio = sim.itemOf(spaceItemId);
    if (!self || !radio) return false;
    const inReach = coffeeRadioReaches(radio, self, radioReach);
    const destination = inReach ? self : findNpcPlace(sim, userId, "radio", clock(), busyZones, spaceItemId);
    if (!destination || !access.canVisit(destination) || (!inReach && !walkTo(destination))) return false;
    if (inReach) walk.cancel();
    const resume = navigation;
    owner = memberId;
    status = "walking";
    deadline = 0;
    return new Promise<boolean>((resolve) => {
      navigation = {
        kind: "radio",
        memberId,
        spaceItemId,
        destination,
        expiresAt: clock() + 45_000,
        resume,
        applying: false,
        apply,
        resolve,
      };
    });
  }

  function finishRadio(trip: RadioNavigation, success: boolean) {
    if (navigation !== trip) return;
    navigation = trip.resume;
    if (navigation) {
      walk.cancel();
      move(0, 0);
      status = "walking";
    } else reset();
    trip.resolve(success);
  }

  async function applyRadio(trip: RadioNavigation) {
    trip.applying = true;
    walk.cancel();
    move(0, 0);
    status = "busy";
    try {
      await trip.apply();
    } catch {
      return finishRadio(trip, false);
    }
    finishRadio(trip, true);
  }

  function moveFor(
    memberId: string,
    action: ResidentMove,
    roomId?: string,
  ): "unavailable" | "stopped" | "following" | "walking" {
    if (navigation?.kind === "radio") return "unavailable";
    const member = sim.avatarOf(memberId);
    const self = sim.avatarOf(userId);
    if (!member || !self || memberId === userId || isStatic || (owner && owner !== memberId))
      return "unavailable";
    if (npcKey === "muc" && action !== "stop_following" && map.zone(member.zoneId ?? "")?.mapKey !== "focus")
      return "unavailable";
    if (action === "stop_following") {
      if (navigation?.kind !== "follow" || navigation.memberId !== memberId) return "unavailable";
      navigation = null;
      walk.cancel();
      useMemberAccess();
      if (owner === memberId) {
        owner = null;
        keepTalking(memberId);
      }
      status = restingStatus();
      deadline = 0;
      rest();
      return "stopped";
    }
    if (navigation && navigation.memberId !== memberId) return "unavailable";
    useMemberAccess(memberId);
    if (action === "follow_player") {
      const at = clock();
      navigation = {
        kind: "follow",
        memberId,
        startedAt: at,
        targetMovedAt: at,
        targetPosition: { x: member.x, y: member.y },
        plannedTarget: { x: member.x, y: member.y },
      };
      owner = memberId;
      status = "walking";
      deadline = at + 5 * 60_000;
      walk.cancel();
      return "following";
    }
    if (!roomId || (npcKey === "muc" && map.zone(roomId)?.mapKey !== "focus")) return "unavailable";
    const point = roomId === "lobby" ? findLobbyPoint(memberId) : findZonePoint(memberId, roomId);
    if (!point || !walkTo(point)) return "unavailable";
    const at = clock();
    navigation = { kind: "place", memberId, zoneId: roomId, destination: point, startedAt: at };
    owner = memberId;
    status = "walking";
    deadline = at + 90_000;
    return "walking";
  }

  function seatIndex(player: Player) {
    return table?.shapes.findIndex((shape) => pointInShape(shape, player.x, player.y - 1)) ?? -1;
  }

  function occupied(id: string) {
    for (const other of others()) {
      if (other.userId !== id && seatIndex(other) >= 0) return true;
    }
    return false;
  }

  function receive(message: ServerMessage) {
    if (access.update(message) && walk.walking) replan = true;
    switch (message.type) {
      case "space:snapshot":
        ids.clear();
        for (const player of message.avatars) ids.add(player.userId);
        break;
      case "avatar:joined":
        ids.add(message.avatar.userId);
        break;
      case "avatar:left":
        ids.delete(message.userId);
        talkers.delete(message.userId);
        if (message.userId === owner || message.userId === navigation?.memberId) reset();
        break;
      case "message:rejected":
        if (message.refType === "table_tennis:join") reset(true);
        break;
      case "table_tennis:state":
        if (navigation?.kind === "radio") return;
        match = message.match;
        if (!match || match.phase === "ended") reset();
        else if (match.north?.userId === userId && match.south?.userId === owner) {
          status = "playing";
          deadline = 0;
        }
        break;
    }
  }

  function canInteract(id: string) {
    const self = sim.avatarOf(userId);
    const actor = sim.avatarOf(id);
    if (!self || !actor || id === userId) return false;
    const selfZoneKey = map.zone(self.zoneId ?? "")?.mapKey;
    const actorZoneKey = map.zone(actor.zoneId ?? "")?.mapKey;
    return (
      self.zoneId === actor.zoneId &&
      (npcKey !== "muc" || (selfZoneKey === "focus" && actorZoneKey === "focus")) &&
      !(npcKey === "may" && (actorZoneKey === "meeting-a" || actorZoneKey === "meeting-b")) &&
      actor.elevation === self.elevation &&
      Math.hypot(self.x - actor.x, self.y - actor.y) <= PROXIMITY_ON_TILES * TILE_PX
    );
  }

  function act(id: string, action: "talk" | "invite" | "cancel") {
    if (action === "cancel") {
      const talked = talkers.delete(id);
      if (owner !== id) {
        if (talked && !owner && !navigation && status === "talking" && !talkers.size) reset();
        return talked;
      }
      if (match) send({ type: "table_tennis:leave", matchId: match.matchId });
      if (navigation) {
        owner = null;
        status = walk.walking ? "walking" : "busy";
        return true;
      }
      reset();
      return true;
    }
    if (!canInteract(id) || playingWithOther(id)) return false;
    if (action === "talk") {
      keepTalking(id);
      if (!navigation && !owner) {
        walk.cancel();
        move(0, 0);
        status = "talking";
      }
      return true;
    }
    if (
      npcKey !== "may" ||
      navigation?.kind === "radio" ||
      (navigation && navigation.memberId !== id) ||
      (owner && owner !== id) ||
      (status !== "idle" && status !== "talking" && status !== "walking" && status !== "busy")
    )
      return false;
    useMemberAccess(id);
    if (!target || occupied(id) || sim.hasTableTennisSeat(id) || !walkTo(target)) return false;
    navigation = null;
    status = "walking";
    move(0, 0);
    talkers.clear();
    owner = id;
    deadline = clock() + IDLE_CONVERSATION_MS;
    return true;
  }

  function disconnect(id: string) {
    const talked = talkers.delete(id);
    if (owner !== id && navigation?.memberId !== id) {
      if (talked && !owner && !navigation && status === "talking" && !talkers.size) reset();
      return;
    }
    if (match) send({ type: "table_tennis:leave", matchId: match.matchId });
    reset();
  }

  function endIdleConversations(now: number) {
    let ended = false;
    for (const [id, until] of talkers) if (now >= until || !sim.avatarOf(id)) ended = talkers.delete(id);
    if (ended && !talkers.size && !owner && !navigation && status === "talking") reset();
  }

  function step() {
    const self = sim.avatarOf(userId);
    if (!self) {
      if (navigation?.kind === "radio") reset();
      return;
    }
    const now = clock();
    endIdleConversations(now);
    if (navigation?.kind === "radio") {
      if (!sim.avatarOf(navigation.memberId)) return reset();
      if (navigation.applying) return;
      const radio = sim.itemOf(navigation.spaceItemId);
      if (!radio || now >= navigation.expiresAt || !access.canVisit(navigation.destination))
        return finishRadio(navigation, false);
      if (coffeeRadioReaches(radio, self, radioReach)) return void applyRadio(navigation);
      if (!walk.walking || (replan && !walkTo(navigation.destination))) return finishRadio(navigation, false);
      replan = false;
      const { dx, dy } = walk.next();
      move(dx, dy);
      return;
    }
    const inviter = owner && sim.avatarOf(owner);
    if ((deadline && now >= deadline) || (owner && !inviter)) return reset();
    if (match) {
      if (match.north?.userId !== userId || match.south?.userId !== owner) {
        send({ type: "table_tennis:leave", matchId: match.matchId });
        return reset(true);
      }
      if (match.phase === "result" && !match.north.ready && match.south.ready)
        send({ type: "table_tennis:rematch", matchId: match.matchId });
      else for (const message of paddle(match, now)) send(message);
      return;
    }
    if (navigation?.kind === "follow") {
      const followed = sim.avatarOf(navigation.memberId);
      if (!followed || now - navigation.startedAt >= 5 * 60_000) return reset();
      const moved =
        Math.hypot(followed.x - navigation.targetPosition.x, followed.y - navigation.targetPosition.y) >= 8;
      if (moved) {
        navigation.targetMovedAt = now;
        navigation.targetPosition = { x: followed.x, y: followed.y };
      }
      if (now - navigation.targetMovedAt >= 60_000) return reset();
      const followedPoint = { x: followed.x, y: followed.y };
      if (!access.canVisit(followedPoint)) {
        navigation.blockedAt ??= now;
        walk.cancel();
        move(0, 0);
        status = "busy";
        if (now - navigation.blockedAt >= 30_000) return reset();
        return;
      }
      navigation.blockedAt = undefined;
      if (Math.hypot(self.x - followed.x, self.y - followed.y) <= TILE_PX) {
        if (walk.walking) walk.cancel();
        move(0, 0);
        return;
      }
      if (
        !walk.walking ||
        Math.hypot(followed.x - navigation.plannedTarget.x, followed.y - navigation.plannedTarget.y) >=
          TILE_PX
      ) {
        navigation.plannedTarget = followedPoint;
        if (!walkTo(followedPoint)) {
          navigation.blockedAt ??= now;
          walk.cancel();
          move(0, 0);
          status = "busy";
          if (now - navigation.blockedAt >= 30_000) return reset();
          return;
        }
      }
      status = "walking";
      const { dx, dy } = walk.next();
      move(dx, dy);
      return;
    }
    if (navigation?.kind === "place") {
      if (!access.canVisit(navigation.destination)) return reset();
      if (walk.walking) {
        const { dx, dy } = walk.next();
        move(dx, dy);
        return;
      }
      navigation.arrivedAt ??= now;
      status = "busy";
      move(0, 0);
      if (now - navigation.arrivedAt >= 30_000) reset();
      return;
    }
    if (isStatic) return;
    if (status === "talking" || status === "busy") return;
    if (busyZones.size !== previousBusy.size || [...busyZones].some((id) => !previousBusy.has(id))) {
      previousBusy = new Set(busyZones);
      replan = walk.walking;
    }
    if (replan) {
      replan = false;
      const destination = walk.route().at(-1);
      if (destination && !walkTo(destination)) return reset(!!owner);
    }
    if (status === "idle") {
      const turn = wander.encounter(self, others(), now);
      if (turn) {
        walk.cancel();
        move(turn.dx, turn.dy);
        send({ type: "avatar:move", tick: sim.currentTick + 2, dx: 0, dy: 0 });
        return rest();
      }
      if (walk.walking && now >= strollUntil) return reset();
      if (!walk.walking && now >= nextStroll) {
        if (!wander.destination(self, others(), walkTo)) return rest();
        strollUntil = now + 20000;
      }
    }
    if (walk.walking) {
      const { dx, dy } = walk.next();
      move(dx, dy);
      if (!walk.walking && !owner) rest();
      return;
    }
    if (inviter && table && target) {
      if (seatIndex(self) !== 0 || occupied(inviter.userId) || !access.canVisit(target)) return reset(true);
      status = "waiting";
      if (
        seatIndex(inviter) === 1 &&
        inviter.elevation === self.elevation &&
        sim.hasTableTennisSeat(inviter.userId)
      )
        send({ type: "table_tennis:join", tableKey: table.interactableKey });
    }
  }

  return {
    step,
    receive,
    act,
    move: moveFor,
    visitRadio,
    disconnect,
    navigating: () => navigation !== null,
    canInteract,
    playingWithOther,
    status: () => status,
    owns: (id: string) => owner === id || talkers.has(id),
  };
}
