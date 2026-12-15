import { expect, test } from "bun:test";
import {
  COFFEE_RADIO_HOME,
  coffeeRadioDrawnReach,
  coffeeRadioReaches,
  GRACE_MS,
  nearbyInteractables,
  type SimResult,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  zoneAtFoot,
} from "@xom/core/sim";
import type { TableTennisMatch } from "@xom/protocol";
import { createNpcActor } from "#src/npc/actor.ts";
import { findNpcPlace } from "#src/npc/place.ts";

const npc = "0198b000-0000-7000-8000-000000000030";
const member = "0198b000-0000-7000-8000-000000000031";
const peer = "0198b000-0000-7000-8000-000000000032";
const tableKey = "pantry-table-tennis";

function setup(busyZones = new Set<string>()) {
  const pantry = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "pantry");
  if (!pantry) throw new Error("Missing pantry");
  const radio = {
    spaceItemId: crypto.randomUUID(),
    itemKey: "radio",
    function: "radio",
    ...COFFEE_RADIO_HOME,
    dir: "down",
    zoneId: pantry.zoneId,
    stored: false,
    level: 1,
    builtin: true,
    placedBy: null,
    state: null,
  } as const;

  let now = 100000;
  const sim = new SpaceSim({
    spaceId: crypto.randomUUID(),
    map: TEAM_OFFICE_MAP_DATA,
    spaceItems: [radio],
    newId: () => crypto.randomUUID(),
    random: () => 0.5,
  });
  let latest: TableTennisMatch | null = null;
  const actor = createNpcActor(sim, npc, emit, () => now, busyZones);
  function emit(result: SimResult) {
    for (const { to, message } of result.out) {
      if (to.kind === "space" ? to.except === npc : !to.userIds.includes(npc)) continue;
      if (message.type === "table_tennis:state") latest = message.match;
      actor.receive(message);
    }
  }
  function join(userId: string, x: number, y: number) {
    emit(
      sim.join(
        {
          userId,
          handle: "test",
          displayName: "Test",
          look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
          role: "member",
          savedPosition: { x, y },
        },
        now,
      ),
    );
  }
  function tick(ms = TICK_MS) {
    now += ms;
    actor.step();
    emit(sim.tick(now));
  }
  function start() {
    expect(actor.act(member, "invite")).toBe(true);
    for (let i = 0; i < 150 && actor.status() === "walking"; i++) tick();
    expect(actor.status()).toBe("waiting");
    expect(sim.hasTableTennisSeat(npc)).toBe(false);
    emit(sim.handle(member, { type: "table_tennis:join", tableKey }, now));
    tick();
    expect(actor.status()).toBe("playing");
    expect(latest?.north?.userId).toBe(npc);
    expect(latest?.south?.userId).toBe(member);
  }
  join(npc, 280, 1076);
  join(member, 208, 1076);
  return { sim, actor, join, emit, tick, start, radio, match: () => latest, now: () => now };
}

test("only a nearby owner can continue or cancel the conversation until expiry", () => {
  const { actor, join, tick } = setup();
  join(peer, 275, 1040);
  expect(actor.act(member, "talk")).toBe(true);
  expect(actor.act(peer, "invite")).toBe(false);
  expect(actor.act(peer, "cancel")).toBe(false);
  tick(90000);
  expect(actor.status()).toBe("idle");
  expect(actor.act(peer, "talk")).toBe(true);
  expect(actor.act(peer, "cancel")).toBe(true);
  expect(actor.owns(peer)).toBe(false);
});

test("a distant member and an occupied table both block invitations", () => {
  const { actor, join, emit, sim, now } = setup();
  join(peer, 688, 580);
  expect(actor.act(peer, "talk")).toBe(false);
  emit(sim.leave(peer, now()));
  join(peer, 208, 966);
  emit(sim.handle(peer, { type: "table_tennis:join", tableKey }, now()));
  expect(actor.act(member, "invite")).toBe(false);
  expect(sim.hasTableTennisSeat(peer)).toBe(true);
});

test("a room becoming private during a walk cancels the route", () => {
  const { actor, join, emit, sim, now, tick } = setup();
  emit(sim.leave(member, now()));
  emit(sim.leave(npc, now()));
  join(npc, 688, 580);
  join(member, 640, 580);
  expect(actor.act(member, "invite")).toBe(true);
  tick();
  const pantry = sim.map.zones.find((z) => z.mapKey === "pantry");
  if (!pantry) throw new Error("Missing pantry");
  emit(sim.configureZone(pantry.zoneId, { name: pantry.name, privacy: "private", mode: pantry.mode }, now()));
  tick();
  expect(actor.owns(member)).toBe(false);
  expect(sim.avatarOf(npc)?.zoneId).not.toBe(pantry.zoneId);
});

test("the actor waits for the inviter, serves once, and honors World disconnect grace", () => {
  const { actor, sim, emit, start, tick, now, match, join } = setup();
  start();
  for (let i = 0; i < 14; i++) tick();
  expect(match()?.north?.swingSeq).toBe(0);
  for (let i = 0; i < 15; i++) tick();
  expect(match()?.phase).toBe("playing");
  expect(match()?.north?.swingSeq).toBe(1);
  emit(sim.disconnect(member, now()));
  expect(match()?.phase).toBe("paused");
  tick();
  join(member, 208, 1076);
  expect(match()?.phase).toBe("playing");
  emit(sim.disconnect(member, now()));
  tick(GRACE_MS + 1);
  expect(actor.status()).toBe("idle");
  expect(sim.hasTableTennisSeat(npc)).toBe(false);
});

test("a rematch requires the member's vote and ends when the member leaves", () => {
  const { actor, sim, emit, start, tick, now, match } = setup();
  start();
  for (let i = 0; i < 5000 && match()?.phase !== "result"; i++) {
    const current = match();
    if (current?.phase === "serve" && current.serving === "south")
      emit(sim.handle(member, { type: "table_tennis:swing", matchId: current.matchId, spin: 0 }, now()));
    tick();
  }
  const result = match();
  if (result?.phase !== "result") throw new Error("No result");
  expect(result.north?.ready).toBe(false);
  emit(sim.handle(member, { type: "table_tennis:rematch", matchId: result.matchId }, now()));
  tick();
  expect(match()?.phase).toBe("serve");
  expect(match()?.matchId).not.toBe(result.matchId);
  emit(sim.leave(member, now()));
  expect(actor.status()).toBe("idle");
  expect(sim.hasTableTennisSeat(npc)).toBe(false);
});

test("a new meeting during a walk cancels the invitation and blocks directions", () => {
  const busy = new Set<string>();
  const { sim, actor, radio, tick, now } = setup(busy);
  expect(actor.act(member, "invite")).toBe(true);
  tick();
  busy.add(radio.zoneId);
  tick();
  expect(actor.owns(member)).toBe(false);
  for (const key of ["pantry", "radio", "table_tennis"] as const)
    expect(findNpcPlace(sim, member, key, now(), busy)).toBeUndefined();
});

test("only the caller's accessible rooms and usable item positions are suggested", () => {
  const { sim, join, emit, radio, now } = setup();
  expect(findNpcPlace(sim, peer, "lobby", now())).toBeUndefined();
  expect(findNpcPlace(sim, member, "garden", now())).toBeUndefined();
  const room = sim.map.zones.find((zone) => zone.mapKey === "meeting-a");
  if (!room) throw new Error("Missing room");
  for (const key of ["whiteboard", "cabinet", "table_tennis"] as const) {
    const target = findNpcPlace(sim, member, key, now());
    if (!target) throw new Error(`Missing ${key}`);
    expect(
      nearbyInteractables(sim.map.interactables, target.x, target.y).some(
        (i) => i.interactable.function === key,
      ),
    ).toBe(true);
  }
  const target = findNpcPlace(sim, member, "radio", now());
  if (!target) throw new Error("Missing radio");
  expect(
    coffeeRadioReaches(
      radio,
      { ...target, elevation: 0, zoneId: zoneAtFoot(sim.map, target.x, target.y) },
      coffeeRadioDrawnReach(),
    ),
  ).toBe(true);
  const place = findNpcPlace(sim, member, "meeting-a", now());
  if (!place) throw new Error("Missing meeting room");
  join(peer, place.x, place.y);
  emit(sim.lockZone(peer, crypto.randomUUID(), now()));
  expect(sim.zoneState(room.zoneId)?.locked).toBe(true);
  expect(findNpcPlace(sim, member, "meeting-a", now())).toBeUndefined();
  expect(findNpcPlace(sim, member, "cabinet", now())).toBeUndefined();
  const board = findNpcPlace(sim, member, "whiteboard", now());
  if (!board) throw new Error("Missing second whiteboard");
  expect(zoneAtFoot(sim.map, board.x, board.y)).toBe(
    sim.map.zones.find((zone) => zone.mapKey === "meeting-b")?.zoneId ?? null,
  );
  emit(sim.unlockZone(peer, crypto.randomUUID(), now()));
  emit(sim.configureZone(room.zoneId, { name: room.name, privacy: "private", mode: room.mode }, now()));
  expect(findNpcPlace(sim, member, "meeting-a", now())).toBeUndefined();
  emit(sim.setZoneAccess(member, [room.zoneId], now()));
  expect(findNpcPlace(sim, member, "meeting-a", now())?.name).toBe(room.name);
});

test("idle movement does not enter a room with an active meeting", () => {
  const busy = new Set<string>();
  const { sim, radio, tick, emit, now, join } = setup(busy);
  emit(sim.leave(member, now()));
  emit(sim.leave(npc, now()));
  join(npc, 688, 580);
  busy.add(radio.zoneId);
  let moved = false;
  for (let i = 0; i < 400; i++) {
    tick();
    const avatar = sim.avatarOf(npc);
    if (avatar?.moving) moved = true;
    expect(avatar?.zoneId).not.toBe(radio.zoneId);
  }
  expect(moved).toBe(true);
});
