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

function setup(busyZones = new Set<string>(), startAtRadio = false) {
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
  if (startAtRadio) {
    join(peer, 208, 1076);
    const point = findNpcPlace(sim, peer, "radio", now);
    if (!point) throw new Error("Missing Radio destination");
    join(npc, point.x, point.y);
    join(member, point.x, point.y + 48);
  } else {
    join(npc, 280, 1076);
    join(member, 208, 1076);
  }
  return { sim, actor, join, emit, tick, start, radio, match: () => latest, now: () => now };
}

test("several nearby members talk at once and each conversation expires by itself", () => {
  const { actor, join, tick } = setup();
  join(peer, 275, 1040);
  expect(actor.act(member, "talk")).toBe(true);
  tick(60000);
  expect(actor.act(peer, "talk")).toBe(true);
  expect(actor.owns(member)).toBe(true);
  expect(actor.owns(peer)).toBe(true);
  tick(30000);
  expect(actor.owns(member)).toBe(false);
  expect(actor.owns(peer)).toBe(true);
  expect(actor.status()).toBe("talking");
  tick(60000);
  expect(actor.owns(peer)).toBe(false);
  expect(actor.status()).toBe("idle");
});

test("closing one conversation keeps the others open", () => {
  const { actor, join } = setup();
  join(peer, 275, 1040);
  expect(actor.act(member, "talk")).toBe(true);
  expect(actor.act(peer, "talk")).toBe(true);
  expect(actor.act(peer, "cancel")).toBe(true);
  expect(actor.owns(member)).toBe(true);
  expect(actor.status()).toBe("talking");
  expect(actor.act(member, "cancel")).toBe(true);
  expect(actor.status()).toBe("idle");
});

test("Mây rests again when the last one talking leaves without owning it", () => {
  const { actor, join, now } = setup();
  join(peer, 275, 1040);
  expect(actor.act(member, "talk")).toBe(true);
  expect(actor.act(peer, "talk")).toBe(true);
  expect(actor.act(member, "cancel")).toBe(true);
  expect(actor.status()).toBe("talking");
  actor.receive({ type: "avatar:left", userId: peer, shortId: 2, t: now() });
  expect(actor.status()).toBe("idle");
});

test("nobody else can talk to Mây while a table tennis game is on", () => {
  const { actor, join, start } = setup();
  join(peer, 275, 1040);
  expect(actor.act(peer, "talk")).toBe(true);
  start();
  expect(actor.owns(peer)).toBe(false);
  expect(actor.playingWithOther(peer)).toBe(true);
  expect(actor.playingWithOther(member)).toBe(false);
  expect(actor.act(peer, "talk")).toBe(false);
  expect(actor.act(peer, "invite")).toBe(false);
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

test("May can route to usable items but cannot enter either meeting room", () => {
  const { sim, actor, radio, now } = setup();
  expect(findNpcPlace(sim, peer, "lobby", now())).toBeUndefined();
  expect(findNpcPlace(sim, member, "garden", now())).toBeUndefined();
  const meetingA = sim.map.zones.find((zone) => zone.mapKey === "meeting-a");
  const meetingB = sim.map.zones.find((zone) => zone.mapKey === "meeting-b");
  if (!meetingA || !meetingB) throw new Error("Missing meeting zones");
  expect(findNpcPlace(sim, member, "meeting-a", now())).toBeUndefined();
  expect(findNpcPlace(sim, member, "meeting-b", now())).toBeUndefined();
  expect(actor.move(member, "go_to_place", meetingA.zoneId)).toBe("unavailable");
  expect(actor.move(member, "go_to_place", meetingB.zoneId)).toBe("unavailable");
  for (const key of ["table_tennis"] as const) {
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
});

test("May can route to the lobby spawn area", () => {
  const { actor } = setup();
  expect(actor.move(member, "go_to_place", "lobby")).toBe("walking");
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

test("Mây walks to Radio, holds position until playback settles and resumes following after chat closes", async () => {
  const { sim, actor, radio, tick } = setup();
  expect(actor.move(member, "follow_player")).toBe("following");
  let calls = 0;
  const playback = Promise.withResolvers<void>();
  const result = actor.visitRadio(member, radio.spaceItemId, () => {
    calls++;
    return playback.promise;
  });
  expect(actor.act(member, "cancel")).toBe(true);
  expect(actor.act(member, "invite")).toBe(false);
  expect(actor.move(member, "follow_player")).toBe("unavailable");
  expect(await actor.visitRadio(member, radio.spaceItemId, async () => {})).toBe(false);
  for (let i = 0; i < 45000 / TICK_MS && !calls; i++) tick();
  expect(calls).toBe(1);
  const arrival = sim.avatarOf(npc);
  if (!arrival) throw new Error("Missing Mây");
  expect(coffeeRadioReaches(radio, arrival, coffeeRadioDrawnReach())).toBe(true);
  for (let i = 0; i < 10; i++) tick();
  expect(sim.avatarOf(npc)).toMatchObject({ x: arrival.x, y: arrival.y });
  expect(calls).toBe(1);
  playback.resolve();
  expect(await result).toBe(true);
  expect(actor.move(member, "stop_following")).toBe("stopped");
});

test("Radio travel aborts on disconnect or at 45 seconds without applying", async () => {
  for (const reason of ["disconnect", "timeout"]) {
    const { actor, radio, tick } = setup();
    let calls = 0;
    const result = actor.visitRadio(member, radio.spaceItemId, async () => {
      calls++;
    });
    expect(actor.navigating()).toBe(true);
    if (reason === "disconnect") actor.disconnect(member);
    else tick(45000);
    expect(await result).toBe(false);
    expect(calls).toBe(0);
    expect(actor.status()).toBe("idle");
  }
});

test("Radio failure releases Mây to wander again", async () => {
  const { actor, radio, tick } = setup();
  let calls = 0;
  const result = actor.visitRadio(member, radio.spaceItemId, async () => {
    calls++;
    throw new Error("Playback failed");
  });
  for (let i = 0; i < 45000 / TICK_MS && !calls; i++) tick();
  expect(await result).toBe(false);
  expect(calls).toBe(1);
  expect(actor.navigating()).toBe(false);
  expect(actor.status()).toBe("idle");
});

test("Mây already beside the Radio can apply without another walk and rejects unknown items", async () => {
  const { actor, radio, tick } = setup(new Set(), true);
  let calls = 0;
  const apply = async () => {
    calls++;
  };
  expect(await actor.visitRadio(member, crypto.randomUUID(), apply)).toBe(false);
  const result = actor.visitRadio(member, radio.spaceItemId, apply);
  tick();
  expect(calls).toBe(1);
  expect(await result).toBe(true);
});
