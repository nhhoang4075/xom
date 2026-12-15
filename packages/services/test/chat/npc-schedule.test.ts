import { expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { createNpcHistory, getNpcSchedule, listNpcBusyZones } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("npc_schedule");
const { meetups, meetupRsvps, spaces, spaceMembers } = schema;
const now = Date.parse("2026-12-14T18:30:00Z");

test("NPC uses the effective space day and the calendar visibility policy without disclosing descriptions", async () => {
  const hostId = await makeUser(deps.db);
  const spaceId = await makeSpace(deps.db, hostId);
  const member = await makeUser(deps.db);
  const guest = await makeUser(deps.db);
  const outsider = await makeUser(deps.db);
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);
  await deps.db
    .update(spaces)
    .set({
      timezone: "UTC",
      pendingTimezone: "Asia/Ho_Chi_Minh",
      timezoneEffectiveAt: new Date("2026-12-14T00:00:00Z"),
    })
    .where(eq(spaces.id, spaceId));
  const event = (title: string, startsAt: string, endsAt: string) => ({
    id: Bun.randomUUIDv7(),
    spaceId,
    hostId,
    title,
    description: "Secret details",
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  });
  const invited = event("Invitation", "2026-12-14T18:00Z", "2026-12-14T19:00Z");
  await deps.db
    .insert(meetups)
    .values([
      { ...invited, visibility: "invited" },
      { ...event("Restricted", "2026-12-14T20:00Z", "2026-12-14T21:00Z"), visibility: "invited" },
      event("Workshop", "2026-12-14T17:00Z", "2026-12-14T17:30Z"),
      event("Yesterday", "2026-12-14T16:00Z", "2026-12-14T17:00Z"),
      event("Tomorrow", "2026-12-15T17:00Z", "2026-12-15T18:00Z"),
      { ...event("Cancelled", "2026-12-14T18:00Z", "2026-12-14T19:00Z"), cancelledAt: new Date(now) },
    ]);
  await deps.db.insert(meetupRsvps).values({ meetupId: invited.id, userId: member, invited: true });
  const schedule = await getNpcSchedule(deps.db, spaceId, member, now);
  expect(schedule).toBe(
    "Lịch ngày 15/12/2026 · Asia/Ho_Chi_Minh\n00:00–00:30  Workshop\n01:00–02:00  Invitation",
  );
  expect(await getNpcSchedule(deps.db, spaceId, hostId, now)).toContain("Restricted");
  expect(await codeOf(getNpcSchedule(deps.db, spaceId, guest, now))).toBe("forbidden");
  expect(await codeOf(getNpcSchedule(deps.db, spaceId, outsider, now))).toBe("not_found");
  const history = createNpcHistory(deps.db, "may", () => now);
  const session = await history.open(spaceId, member);
  expect(await session.reserve()).toBe(true);
  await session.finish("Schedule", schedule, true);
  const restored = await (await createNpcHistory(deps.db, "may", () => now).open(spaceId, member)).snapshot();
  expect(restored.history[1]).toMatchObject({ role: "assistant", content: schedule, omitFromModel: true });
  expect(restored.history.filter((line) => !line.omitFromModel).map((line) => line.content)).toEqual([
    "Schedule",
  ]);
});

test("NPC caps a long schedule and counts only the remaining visible events", async () => {
  const hostId = await makeUser(deps.db);
  const spaceId = await makeSpace(deps.db, hostId);
  expect(await getNpcSchedule(deps.db, spaceId, hostId, now)).toContain("Hôm nay chưa có sự kiện nào.");
  await deps.db.insert(meetups).values(
    Array.from({ length: 10 }, () => ({
      spaceId,
      hostId,
      title: "X".repeat(120),
      startsAt: new Date(now),
      endsAt: new Date(now + 3600_000),
    })),
  );
  const schedule = await getNpcSchedule(deps.db, spaceId, hostId, now);
  expect(schedule).toContain("Còn 4 sự kiện khác trong Lịch.");
  expect(schedule.length).toBeLessThan(600);
});

test("NPC routing sees only zone IDs of active meetings, including private ones", async () => {
  const { db } = deps;
  const hostId = await makeUser(db);
  const spaceId = await makeSpace(db, hostId);
  const otherSpace = await makeSpace(db, hostId);
  const zoneId = Bun.randomUUIDv7();
  await db.insert(schema.zones).values({ id: zoneId, spaceId, zoneKey: "room", name: "Room" });
  const event = {
    spaceId,
    zoneId,
    hostId,
    title: "Private",
    startsAt: new Date(now),
    endsAt: new Date(now + 3600_000),
  };
  await db.insert(meetups).values([
    { ...event, visibility: "invited" },
    { ...event, zoneId: null },
    { ...event, cancelledAt: new Date(now), endsAt: new Date(now + 7200_000) },
  ]);
  expect(await listNpcBusyZones(db, spaceId, now - 1)).toEqual([]);
  expect(await listNpcBusyZones(db, spaceId, now)).toEqual([zoneId]);
  expect(await listNpcBusyZones(db, otherSpace, now)).toEqual([]);
  expect(await listNpcBusyZones(db, spaceId, now + 3600_000)).toEqual([]);
});
