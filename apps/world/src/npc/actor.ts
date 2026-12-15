import {
  AutoWalk,
  builtInDoorGates,
  type PathPoint,
  PROXIMITY_ON_TILES,
  pathContext,
  pointInShape,
  type SimResult,
  type SpaceSim,
  shapeBounds,
  TILE_PX,
} from "@xom/core/sim";
import type { ClientMessage, NpcReply, ServerMessage, TableTennisMatch } from "@xom/protocol";
import { createNpcAccess } from "./access.ts";
import { createNpcPaddle } from "./paddle.ts";
import { createNpcWander } from "./wander.ts";

type Player = NonNullable<ReturnType<SpaceSim["avatarOf"]>>;

export function createNpcActor(
  sim: SpaceSim,
  userId: string,
  emit: (result: SimResult, now: number) => void,
  clock = Date.now,
  busyZones: ReadonlySet<string> = new Set(),
) {
  const { map } = sim;
  const access = createNpcAccess(sim, clock, busyZones);
  let previousBusy = new Set(busyZones);
  const gates = builtInDoorGates(map, (_, id) => access.entry(id));
  const table = map.interactables.find((item) => item.function === "table_tennis");
  const north = table?.shapes[0] && shapeBounds(table.shapes[0]);
  const target = north && { x: (north.left + north.right) / 2, y: (north.top + north.bottom) / 2 };
  const paddle = createNpcPaddle("north");
  const wander = createNpcWander(map, access.canVisit);
  const ids = new Set<string>();
  const walk = new AutoWalk({
    position: () => sim.avatarOf(userId) ?? null,
    context: () => {
      const subject = sim.avatarOf(userId);
      return subject ? pathContext({ map, gates, subject, entry: access.entry, now: clock() }) : null;
    },
  });
  let owner: string | null = null;
  let status: NpcReply["status"] = "idle";
  let match: TableTennisMatch | null = null;
  let deadline = 0;
  let nextStroll = clock() + 2000;
  let strollUntil = 0;
  let replan = false;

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
    nextStroll = clock() + 2000 + Math.random() * 2000;
  }

  function reset(busy = false) {
    match = null;
    owner = null;
    status = busy ? "busy" : "idle";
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
        if (message.userId === owner) reset();
        break;
      case "message:rejected":
        if (message.refType === "table_tennis:join") reset(true);
        break;
      case "table_tennis:state":
        match = message.match;
        if (!match || match.phase === "ended") reset();
        else if (match.north?.userId === userId && match.south?.userId === owner) {
          status = "playing";
          deadline = 0;
        }
        break;
    }
  }

  function act(id: string, action: "talk" | "invite" | "cancel") {
    if (action === "cancel") {
      if (owner !== id) return false;
      if (match) send({ type: "table_tennis:leave", matchId: match.matchId });
      reset();
      return true;
    }
    const self = sim.avatarOf(userId);
    const actor = sim.avatarOf(id);
    if (
      id === userId ||
      !self ||
      !actor ||
      actor.elevation !== self.elevation ||
      Math.hypot(self.x - actor.x, self.y - actor.y) > PROXIMITY_ON_TILES * TILE_PX ||
      (owner && owner !== id) ||
      (status !== "idle" && status !== "talking")
    )
      return false;
    if (action === "invite") {
      if (!target || occupied(id) || sim.hasTableTennisSeat(id) || !walkTo(target)) return false;
      status = "walking";
    } else {
      walk.cancel();
      status = "talking";
    }
    move(0, 0);
    owner = id;
    deadline = clock() + 90000;
    return true;
  }

  function step() {
    const self = sim.avatarOf(userId);
    if (!self) return;
    const now = clock();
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

  return { step, receive, act, status: () => status, owns: (id: string) => owner === id };
}
