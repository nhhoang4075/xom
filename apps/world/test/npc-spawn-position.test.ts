import { expect, test } from "bun:test";
import { SpaceSim, TEAM_OFFICE_MAP_DATA, zoneAtFoot } from "@xom/core/sim";
import { NPC_PROFILES } from "@xom/protocol";
import { residentSpawnPosition } from "#src/npc/spawn-position.ts";

test("An joins behind the reception desk without a spawn adjustment", () => {
  const sim = new SpaceSim({
    spaceId: crypto.randomUUID(),
    map: TEAM_OFFICE_MAP_DATA,
    newId: () => crypto.randomUUID(),
    random: () => 0.5,
  });
  const profile = NPC_PROFILES.find((item) => item.key === "an");
  if (!profile) throw new Error("Missing An profile");
  const position = residentSpawnPosition(sim, profile.key);
  if (!position) throw new Error("Missing An spawn position");
  const userId = crypto.randomUUID();
  sim.join(
    {
      userId,
      handle: "npc_an",
      displayName: profile.displayName,
      look: profile.look,
      role: "member",
      npc: true,
      savedPosition: position,
    },
    0,
  );
  const avatar = sim.avatarOf(userId);
  expect(avatar?.x).toBe(position.x);
  expect(avatar?.y).toBe(position.y);
});

test("Mực starts inside the focus zone by one of its bookcases", () => {
  const sim = new SpaceSim({
    spaceId: crypto.randomUUID(),
    map: TEAM_OFFICE_MAP_DATA,
    newId: () => crypto.randomUUID(),
    random: () => 0.5,
  });
  const position = residentSpawnPosition(sim, "muc");
  if (!position) throw new Error("Missing Mực spawn position");
  const focus = sim.map.zones.find((zone) => zone.mapKey === "focus");
  if (!focus) throw new Error("Missing focus zone");
  expect(zoneAtFoot(sim.map, position.x, position.y)).toBe(focus.zoneId);
  expect(
    Math.min(
      Math.hypot(position.x - 21 * 32, position.y - 28 * 32),
      Math.hypot(position.x - 35 * 32, position.y - 28 * 32),
    ),
  ).toBeLessThanOrEqual(64);
});
