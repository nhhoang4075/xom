import { describe, expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import { createSpace, renameZone } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers, zones } = schema;
const { deps, signUp, codeOf } = useServices("zones");

async function setup(visibility: "private" | "public" = "private") {
  const owner = (await signUp("owner")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm test",
    templateKey: "team_office",
    visibility,
    description: "",
  });
  const rows = await deps.db.select().from(zones).where(eq(zones.spaceId, space.spaceId));
  const idOf = (key: string) => rows.find((r) => r.zoneKey === key)!.id;
  const join = async (role: "admin" | "member" | "guest") => {
    const userId = (await signUp(role)).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId, role });
    return userId;
  };
  return { owner, spaceId: space.spaceId, a: idOf("meeting-a"), b: idOf("meeting-b"), join };
}

const nameOf = async (zoneId: string) =>
  (await deps.db.select({ name: zones.name }).from(zones).where(eq(zones.id, zoneId)))[0]?.name;

describe("renameZone", () => {
  test("owner and admin rename; the event carries accessChanged false", async () => {
    const s = await setup();
    const events: BusEvent[] = [];
    const eventBus = new MemoryEventBus();
    await eventBus.subscribe({ group: "t", consumer: "t" }, async (e) => void events.push(e));
    const out = await renameZone({ ...deps, eventBus }, s.owner, s.spaceId, s.a, { name: "Phòng đọc" });
    expect(out).toMatchObject({ zoneId: s.a, mapKey: "meeting-a", name: "Phòng đọc", mode: "talk" });
    await renameZone(deps, await s.join("admin"), s.spaceId, s.a, { name: "Phòng ĐỌC" });
    expect(await nameOf(s.a)).toBe("Phòng ĐỌC");
    await Bun.sleep(20);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "zone.configured",
      spaceId: s.spaceId,
      data: { zoneId: s.a, name: "Phòng đọc", privacy: "open", mode: "talk", accessChanged: false },
    });
  });

  test("members, guests and outsiders cannot rename; another space's zone is not found", async () => {
    const s = await setup();
    const other = await setup();
    const open = await setup("public");
    const input = { name: "Mới" };
    const outsider = (await signUp("outsider")).user.id;
    for (const role of ["member", "guest"] as const)
      expect(await codeOf(renameZone(deps, await s.join(role), s.spaceId, s.a, input))).toBe("forbidden");
    expect(await codeOf(renameZone(deps, outsider, s.spaceId, s.a, input))).toBe("not_found");
    expect(await codeOf(renameZone(deps, outsider, open.spaceId, deps.ids.uuid(), input))).toBe("forbidden");
    expect(await codeOf(renameZone(deps, s.owner, s.spaceId, other.a, input))).toBe("not_found");
    expect(await nameOf(other.a)).toBe("Phòng họp A");
  });

  test("a name is unique in the space ignoring case, also under concurrent renames", async () => {
    const s = await setup();
    expect(await codeOf(renameZone(deps, s.owner, s.spaceId, s.a, { name: "PHÒNG HỌP B" }))).toBe("conflict");
    const results = await Promise.all(
      [s.a, s.b].map((zoneId) => codeOf(renameZone(deps, s.owner, s.spaceId, zoneId, { name: "Chung" }))),
    );
    expect(results.sort()).toEqual(["conflict", "no error"]);
  });
});
