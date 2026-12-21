import { expect, test } from "bun:test";
import { SpaceSim, TEAM_OFFICE_MAP_DATA, TICK_MS } from "@xom/core/sim";
import { createNpcActor } from "#src/npc/actor.ts";
import { residentSpawnPosition } from "#src/npc/spawn-position.ts";

const residentId = () => crypto.randomUUID();

function makeSim() {
  return new SpaceSim({
    spaceId: crypto.randomUUID(),
    map: TEAM_OFFICE_MAP_DATA,
    newId: residentId,
    random: () => 0.5,
  });
}

test("An stays behind the reception desk and cannot be routed elsewhere", () => {
  const sim = makeSim();
  const anId = residentId();
  const position = residentSpawnPosition(sim, "an");
  if (!position) throw new Error("Missing An spawn position");
  sim.join(
    {
      userId: anId,
      handle: "npc_an",
      displayName: "An",
      look: { body: { itemKey: "body_02" }, outfit: { itemKey: "outfit_05", variant: "01" }, hair: null },
      role: "member",
      npc: true,
      savedPosition: position,
    },
    0,
  );
  const actor = createNpcActor(
    sim,
    anId,
    () => {},
    () => 100_000,
    new Set(),
    "an",
  );
  const start = sim.avatarOf(anId);
  expect(start).toMatchObject(position);
  const pantry = sim.map.zones.find((zone) => zone.mapKey === "pantry");
  if (!pantry) throw new Error("Missing pantry");
  expect(actor.move(residentId(), "go_to_place", pantry.zoneId)).toBe("unavailable");
  for (let i = 0; i < 500; i++) {
    actor.step();
    sim.tick((i + 1) * TICK_MS);
  }
  expect(sim.avatarOf(anId)).toMatchObject(position);
});

test("Mực never wanders outside the focus zone", () => {
  const sim = makeSim();
  const mucId = residentId();
  const position = residentSpawnPosition(sim, "muc");
  const focus = sim.map.zones.find((zone) => zone.mapKey === "focus");
  if (!position || !focus) throw new Error("Missing focus spawn");
  sim.join(
    {
      userId: mucId,
      handle: "npc_muc",
      displayName: "Mực",
      look: { body: { itemKey: "body_03" }, outfit: { itemKey: "outfit_20", variant: "01" }, hair: null },
      role: "member",
      npc: true,
      savedPosition: position,
    },
    0,
  );
  let at = 100_000;
  const actor = createNpcActor(
    sim,
    mucId,
    () => {},
    () => at,
    new Set(),
    "muc",
  );
  for (let i = 0; i < 600; i++) {
    at += TICK_MS;
    actor.step();
    sim.tick(at);
    expect(sim.avatarOf(mucId)?.zoneId).toBe(focus.zoneId);
  }
});

test("closing the NPC dialog releases its owner while following continues", () => {
  const sim = makeSim();
  const mayId = residentId();
  const memberId = residentId();
  const peerId = residentId();
  sim.join(
    {
      userId: mayId,
      handle: "npc_may",
      displayName: "Mây",
      look: { body: { itemKey: "body_02" }, outfit: { itemKey: "outfit_11", variant: "04" }, hair: null },
      role: "member",
      npc: true,
      savedPosition: { x: 280, y: 1076 },
    },
    0,
  );
  sim.join(
    {
      userId: memberId,
      handle: "member",
      displayName: "Member",
      look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
      role: "member",
      savedPosition: { x: 208, y: 1076 },
    },
    0,
  );
  sim.join(
    {
      userId: peerId,
      handle: "peer",
      displayName: "Peer",
      look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
      role: "member",
    },
    0,
  );
  let at = 100_000;
  const actor = createNpcActor(
    sim,
    mayId,
    () => {},
    () => at,
    new Set(),
    "may",
  );
  expect(actor.move(memberId, "follow_player")).toBe("following");
  expect(actor.move(peerId, "follow_player")).toBe("unavailable");
  expect(actor.act(memberId, "cancel")).toBe(true);
  expect(actor.owns(memberId)).toBe(false);
  const start = sim.avatarOf(mayId);
  for (let i = 0; i < 8; i++) {
    at += TICK_MS;
    actor.step();
    sim.tick(at);
  }
  const after = sim.avatarOf(mayId);
  expect(Math.hypot((after?.x ?? 0) - (start?.x ?? 0), (after?.y ?? 0) - (start?.y ?? 0))).toBeGreaterThan(0);
  expect(actor.move(memberId, "stop_following")).toBe("stopped");
  expect(actor.navigating()).toBe(false);
});

test("Mây stops waiting outside a blocked meeting after thirty seconds", () => {
  const sim = makeSim();
  const mayId = residentId();
  const memberId = residentId();
  const meeting = sim.map.zones.find((zone) => zone.mapKey === "meeting-a");
  if (!meeting) throw new Error("Missing meeting A");
  sim.join(
    {
      userId: mayId,
      handle: "npc_may",
      displayName: "Mây",
      look: { body: { itemKey: "body_02" }, outfit: { itemKey: "outfit_11", variant: "04" }, hair: null },
      role: "member",
      npc: true,
      savedPosition: { x: 688, y: 580 },
    },
    0,
  );
  sim.join(
    {
      userId: memberId,
      handle: "member",
      displayName: "Member",
      look: { body: { itemKey: "body_01" }, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
      role: "member",
      savedPosition: { x: 224, y: 400 },
    },
    0,
  );
  let at = 100_000;
  const actor = createNpcActor(
    sim,
    mayId,
    () => {},
    () => at,
    new Set(),
    "may",
  );
  expect(actor.move(memberId, "follow_player")).toBe("following");
  actor.step();
  for (let i = 0; i < 30; i++) {
    at += 1000;
    actor.step();
  }
  expect(actor.owns(memberId)).toBe(false);
  expect(sim.map.zone(sim.avatarOf(mayId)?.zoneId ?? "")?.mapKey).not.toBe("meeting-a");
  expect(sim.map.zone(sim.avatarOf(mayId)?.zoneId ?? "")?.mapKey).not.toBe("meeting-b");
  expect(meeting.mapKey).toBe("meeting-a");
});
