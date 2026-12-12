import { describe, expect, test } from "bun:test";
import {
  type MapData,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  TILE_PX,
  ZONE_BLOCKED_INTERVAL_MS,
} from "@xom/core/sim";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [ME, INSIDE] = [uid(1), uid(2)];
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const rooms = [
  { mapKey: "meeting-a", from: { x: 224, y: 546 }, dx: 0, dy: -1 },
  { mapKey: "meeting-b", from: { x: 640, y: 546 }, dx: 0, dy: -1 },
  { mapKey: "event-hall", from: { x: 1294, y: 476 }, dx: 1, dy: 0 },
] as const;

function push(room: (typeof rooms)[number], mode: "private" | "locked", role: "member" | "owner" | "admin") {
  const zone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === room.mapKey);
  if (!zone) throw new Error(`zone ${room.mapKey} missing`);
  const data: MapData = {
    ...TEAM_OFFICE_MAP_DATA,
    areas: TEAM_OFFICE_MAP_DATA.areas.map((a) => ({ ...a, unlocked: true })),
    zones: TEAM_OFFICE_MAP_DATA.zones.map((z) =>
      z === zone && mode === "private" ? { ...z, privacy: "private" } : z,
    ),
  };
  const sim = new SpaceSim({ spaceId: uid(900), map: data, newId: () => uid(901), random: () => 0.5 });
  let now = 1_000_000;
  const join = (userId: string, as: "member" | "owner" | "admin", at: { x: number; y: number }) =>
    sim.join({ userId, handle: "u", displayName: "U", look, role: as, savedPosition: at }, now);
  if (mode === "locked") {
    join(INSIDE, "member", {
      x: (zone.rect.tx + 2) * TILE_PX,
      y: (zone.rect.ty + zone.rect.th - 1) * TILE_PX,
    });
    sim.lockZone(INSIDE, "client-lock-0001", now);
  }
  join(ME, role, room.from);
  let entered = false;
  const blocked: { at: number; zoneId: string; reason: string; canKnock: boolean }[] = [];
  const ticks = Math.ceil((ZONE_BLOCKED_INTERVAL_MS * 2) / TICK_MS);
  for (let i = 0; i < ticks; i++) {
    sim.move(ME, { tick: sim.currentTick + 1, dx: room.dx, dy: room.dy }, now);
    now += TICK_MS;
    for (const { message: m } of sim.tick(now).out)
      if (m.type === "zone:blocked")
        blocked.push({ at: now, zoneId: m.zoneId, reason: m.reason, canKnock: m.canKnock });
    entered ||= sim.avatarOf(ME)?.zoneId === zone.zoneId;
  }
  return { zone, blocked, entered, avatar: sim.avatarOf(ME) };
}

describe("pushing against a door that refuses this user", () => {
  for (const room of rooms)
    for (const mode of ["private", "locked"] as const)
      test(`${room.mapKey}, ${mode}: zone:blocked once per interval, from outside the zone`, () => {
        const { zone, blocked, avatar } = push(room, mode, "member");
        expect(avatar?.zoneId).toBeNull();
        expect(blocked.length).toBe(2);
        expect(blocked[0]).toMatchObject({
          zoneId: zone.zoneId,
          reason: mode,
          canKnock: mode === "locked",
        });
        expect((blocked[1]?.at ?? 0) - (blocked[0]?.at ?? 0)).toBeGreaterThanOrEqual(
          ZONE_BLOCKED_INTERVAL_MS,
        );
      });

  for (const room of rooms)
    for (const role of ["owner", "admin"] as const)
      test(`${room.mapKey}: ${role} is blocked by a locked door`, () => {
        const { blocked, entered } = push(room, "locked", role);
        expect(blocked.length).toBe(2);
        expect(blocked[0]).toMatchObject({ reason: "locked", canKnock: true });
        expect(entered).toBe(false);
      });
});
