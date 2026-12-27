import { describe, expect, test } from "bun:test";
import { endpointById } from "@xom/protocol";
import { and, eq, sql } from "drizzle-orm";
import { createSpace, joinSpace, listSpaces, listZones, loadSpaceMap } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp, codeOf } = useServices("discovery");
const query = (value: unknown = {}) => endpointById("listSpaces").query.parse(value);

async function fixture() {
  const owner = (await signUp("owner")).user.id;
  const admin = (await signUp("admin")).user.id;
  const member = (await signUp("member")).user.id;
  const guest = (await signUp("guest")).user.id;
  const outsider = (await signUp("outside")).user.id;
  const space = await createSpace(deps, owner, {
    name: `Xóm ${owner}`,
    templateKey: "team_office",
    visibility: "public",
    description: "",
  });
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId: space.spaceId, userId: admin, role: "admin" },
    { spaceId: space.spaceId, userId: member, role: "member" },
    { spaceId: space.spaceId, userId: guest, role: "guest" },
  ]);
  return { owner, admin, member, guest, outsider, spaceId: space.spaceId };
}

async function insertUsers(n: number) {
  const users = Array.from({ length: n }, () => {
    const id = deps.ids.uuid();
    return {
      id,
      handle: `u_${id.replaceAll("-", "").slice(-24)}`,
      email: `${id}@test.vn`,
      displayName: "Thành viên",
    };
  });
  await deps.db.insert(schema.users).values(users);
  return users;
}

describe("F-ADM-01/03: discovery, join and open zones", () => {
  test("50 counts every role; concurrent joins cannot overfill and existing members still succeed", async () => {
    const f = await fixture();
    const users = await insertUsers(48);
    await deps.db
      .insert(schema.spaceMembers)
      .values(
        users.slice(0, 45).map((user) => ({ spaceId: f.spaceId, userId: user.id, role: "guest" as const })),
      );
    const candidates = users.slice(45);
    const results = await Promise.all(candidates.map((user) => codeOf(joinSpace(deps, user.id, f.spaceId))));
    expect(results.filter((code) => code === "no error")).toHaveLength(1);
    expect(results.filter((code) => code === "quota_exceeded")).toHaveLength(2);
    expect(
      await deps.db.select().from(schema.spaceMembers).where(eq(schema.spaceMembers.spaceId, f.spaceId)),
    ).toHaveLength(50);
    expect((await joinSpace(deps, f.owner, f.spaceId)).role).toBe("owner");
    expect((await joinSpace(deps, f.admin, f.spaceId)).role).toBe("admin");
    const winner = candidates[results.indexOf("no error")]!;
    expect((await joinSpace(deps, winner.id, f.spaceId)).role).toBe("member");
    await deps.db
      .update(schema.spaces)
      .set({ visibility: "unlisted" })
      .where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(joinSpace(deps, f.outsider, f.spaceId))).toBe("quota_exceeded");
  });

  test("discovery excludes private/unlisted/deleted spaces, exact slug permits only unlisted/public", async () => {
    const owner = (await signUp("discover")).user.id;
    const ids: string[] = [];
    for (const visibility of ["public", "unlisted", "private"] as const) {
      const space = await createSpace(deps, owner, {
        name: `Visible ${visibility}`,
        templateKey: "team_office",
        visibility,
        description: "",
      });
      ids.push(space.spaceId);
      await deps.db
        .update(schema.spaces)
        .set({ slug: `s-${space.spaceId}` })
        .where(eq(schema.spaces.id, space.spaceId));
    }
    expect(
      (await listSpaces(deps, owner, query({ q: "Visible" }))).items.map((space) => space.spaceId),
    ).toEqual([ids[0]!]);
    expect(
      (await listSpaces(deps, null, query({ slug: `s-${ids[1]}` }))).items.map((space) => space.spaceId),
    ).toEqual([ids[1]!]);
    expect((await listSpaces(deps, owner, query({ slug: `s-${ids[2]}` }))).items).toEqual([]);
    await deps.db.update(schema.spaces).set({ deletedAt: new Date() }).where(eq(schema.spaces.id, ids[0]!));
    expect((await listSpaces(deps, null, query({ q: "Visible" }))).items).toEqual([]);
  });

  test("discovery rates placed items only and counts visible live members per space", async () => {
    await deps.db
      .insert(schema.items)
      .values({
        itemKey: "painting",
        kind: "furniture",
        name: "Tranh",
        price: 100,
        footprintW: 1,
        footprintH: 1,
      })
      .onConflictDoNothing();
    const { spaceId, owner, member, admin, guest, outsider } = await fixture();
    const other = await createSpace(deps, owner, {
      name: "Second office",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    await deps.db.insert(schema.spaceItems).values([
      { id: deps.ids.uuid(), spaceId, itemKey: "painting", tx: 1, ty: 1 },
      { id: deps.ids.uuid(), spaceId, itemKey: "painting", tx: 2, ty: 1 },
      { id: deps.ids.uuid(), spaceId, itemKey: "painting", storedAt: deps.clock.now() },
    ]);
    for (const [userId, visibility] of [
      [member, "everyone"],
      [admin, "shared_spaces"],
      [guest, "nobody"],
    ] as const) {
      const settings = { privacy: { presenceVisibleTo: visibility } };
      await deps.db
        .insert(schema.userSettings)
        .values({ userId, settings })
        .onConflictDoUpdate({ target: schema.userSettings.userId, set: { settings } });
      await deps.presenceStore.set(spaceId, userId, { state: "away", connectedAt: 1 });
    }
    await deps.presenceStore.set(spaceId, owner, { state: "online", connectedAt: 1 });
    const page = await listSpaces(deps, owner, query());
    expect(endpointById("listSpaces").response.parse(page)).toEqual(page);
    expect(page.items.find((s) => s.spaceId === spaceId)).toMatchObject({
      onlineCount: 3,
      stars: { total: 2, scenery: 7, utility: 20 },
    });
    expect(page.items.find((s) => s.spaceId === other.spaceId)).toMatchObject({
      onlineCount: 0,
      stars: { total: 1 },
    });
    const outside = await listSpaces(deps, outsider, query());
    expect(outside.items.find((s) => s.spaceId === spaceId)?.onlineCount).toBe(1);
    await deps.presenceStore.set(spaceId, member, { state: "offline", connectedAt: 1 });
    expect(
      (await listSpaces(deps, owner, query())).items.find((s) => s.spaceId === spaceId)?.onlineCount,
    ).toBe(2);
  });

  test("discovery page reports each space's own member count", async () => {
    const owner = (await signUp("counts")).user.id;
    const others = await Promise.all([signUp("c1"), signUp("c2"), signUp("c3")]);
    const spaces = [];
    for (let i = 0; i < 3; i++)
      spaces.push(
        await createSpace(deps, owner, {
          name: `Counted ${i}`,
          templateKey: "team_office",
          visibility: "public",
          description: "",
        }),
      );
    await joinSpace(deps, others[0]?.user.id ?? "", spaces[1]?.spaceId ?? "");
    for (const other of others) await joinSpace(deps, other.user.id, spaces[2]?.spaceId ?? "");
    const { items } = await listSpaces(deps, owner, query({ q: "Counted" }));
    const counts = new Map(items.map((space) => [space.name, space.memberCount]));
    expect(counts.get("Counted 0")).toBe(1);
    expect(counts.get("Counted 1")).toBe(2);
    expect(counts.get("Counted 2")).toBe(4);
  });

  test("cursor is signed; tied timestamps paginate by descending ID without duplicates", async () => {
    const owner = (await signUp("pages")).user.id;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const space = await createSpace(deps, owner, {
        name: `Pagination ${i}`,
        templateKey: "team_office",
        visibility: "public",
        description: "",
      });
      ids.push(space.spaceId);
      await deps.db
        .update(schema.spaces)
        .set({ createdAt: new Date("2026-10-22T14:00:00Z") })
        .where(eq(schema.spaces.id, space.spaceId));
    }
    const first = await listSpaces(deps, null, query({ q: "Pagination", limit: 2 }));
    const second = await listSpaces(
      deps,
      null,
      query({ q: "Pagination", limit: 2, cursor: first.nextCursor }),
    );
    expect([...first.items, ...second.items].map((space) => space.spaceId)).toEqual(ids.sort().reverse());
    expect(second.nextCursor).toBeNull();
    expect(await codeOf(listSpaces(deps, null, query({ cursor: `${first.nextCursor}x` })))).toBe(
      "validation_failed",
    );
    expect((await listSpaces(deps, null, query({ q: "%" }))).items).toEqual([]);
  });

  test("a listed space reports its joinPolicy", async () => {
    const owner = (await signUp("policy")).user.id;
    const open = await createSpace(deps, owner, {
      name: "Policy open",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    const approval = await createSpace(deps, owner, {
      name: "Policy approval",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    await deps.db
      .update(schema.spaces)
      .set({ joinPolicy: "approval" })
      .where(eq(schema.spaces.id, approval.spaceId));
    const { items } = await listSpaces(deps, owner, query({ q: "Policy" }));
    const policies = new Map(items.map((space) => [space.spaceId, space.joinPolicy]));
    expect(policies.get(open.spaceId)).toBe("open");
    expect(policies.get(approval.spaceId)).toBe("approval");
  });

  test("repeated joins keep the first joinedAt, also once the xóm is full", async () => {
    const f = await fixture();
    const first = await joinSpace(deps, f.outsider, f.spaceId);
    for (let i = 0; i < 3; i++)
      expect((await joinSpace(deps, f.outsider, f.spaceId)).joinedAt).toBe(first.joinedAt);
    const filler = await insertUsers(45);
    await deps.db
      .insert(schema.spaceMembers)
      .values(filler.map((user) => ({ spaceId: f.spaceId, userId: user.id, role: "member" as const })));
    expect(
      await deps.db.select().from(schema.spaceMembers).where(eq(schema.spaceMembers.spaceId, f.spaceId)),
    ).toHaveLength(50);
    for (let i = 0; i < 3; i++) {
      const again = await joinSpace(deps, f.outsider, f.spaceId);
      expect(again.joinedAt).toBe(first.joinedAt);
      expect(again.role).toBe("member");
    }
    const late = (await signUp("late")).user.id;
    expect(await codeOf(joinSpace(deps, late, f.spaceId))).toBe("quota_exceeded");
  });

  test("discovery cursor keeps microseconds between two spaces", async () => {
    const owner = (await signUp("micro")).user.id;
    const [older, newer] = [
      await createSpace(deps, owner, {
        name: "Micro older",
        templateKey: "team_office",
        visibility: "public",
        description: "",
      }),
      await createSpace(deps, owner, {
        name: "Micro newer",
        templateKey: "team_office",
        visibility: "public",
        description: "",
      }),
    ];
    await deps.db
      .update(schema.spaces)
      .set({ createdAt: sql`'2026-10-22T14:00:00.000001Z'::timestamptz` })
      .where(eq(schema.spaces.id, older.spaceId));
    await deps.db
      .update(schema.spaces)
      .set({ createdAt: sql`'2026-10-22T14:00:00.000002Z'::timestamptz` })
      .where(eq(schema.spaces.id, newer.spaceId));
    const first = await listSpaces(deps, null, query({ q: "Micro", limit: 1 }));
    expect(first.items.map((space) => space.spaceId)).toEqual([newer.spaceId]);
    const next = await listSpaces(deps, null, query({ q: "Micro", limit: 1, cursor: first.nextCursor }));
    expect(next.items.map((space) => space.spaceId)).toEqual([older.spaceId]);
    expect(next.nextCursor).toBeNull();
  });

  test("public/unlisted join is idempotent, preserves role, rejects banned users and private spaces", async () => {
    const f = await fixture();
    const members = await Promise.all(
      Array.from({ length: 5 }, () => joinSpace(deps, f.outsider, f.spaceId)),
    );
    expect(members.every((member) => member.role === "member")).toBe(true);
    expect((await joinSpace(deps, f.owner, f.spaceId)).role).toBe("owner");
    const rows = await deps.db
      .select()
      .from(schema.spaceMembers)
      .where(and(eq(schema.spaceMembers.spaceId, f.spaceId), eq(schema.spaceMembers.userId, f.outsider)));
    expect(rows).toHaveLength(1);
    await deps.db
      .insert(schema.spaceBans)
      .values({ spaceId: f.spaceId, userId: f.outsider, bannedBy: f.owner });
    expect(await codeOf(joinSpace(deps, f.outsider, f.spaceId))).toBe("forbidden");
    await deps.db
      .update(schema.spaces)
      .set({ visibility: "unlisted" })
      .where(eq(schema.spaces.id, f.spaceId));
    expect((await joinSpace(deps, f.member, f.spaceId)).role).toBe("member");
    const newMember = (await signUp("unlisted")).user.id;
    expect((await joinSpace(deps, newMember, f.spaceId)).role).toBe("member");
    await deps.db.update(schema.spaces).set({ visibility: "private" }).where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(joinSpace(deps, f.outsider, f.spaceId))).toBe("not_found");
  });

  test("approval xóm refuses newcomers with 403 and gives members their Member back; open still joins; unlisted and private unchanged", async () => {
    const f = await fixture();
    const joiner = (await signUp("approval")).user.id;
    const first = await joinSpace(deps, joiner, f.spaceId);
    expect(first.role).toBe("member");

    await deps.db
      .update(schema.spaces)
      .set({ joinPolicy: "approval" })
      .where(eq(schema.spaces.id, f.spaceId));
    expect(await joinSpace(deps, joiner, f.spaceId)).toEqual(first);
    const admin = await joinSpace(deps, f.admin, f.spaceId);
    expect(admin.role).toBe("admin");
    expect(await joinSpace(deps, f.admin, f.spaceId)).toEqual(admin);
    const newcomer = (await signUp("waiting")).user.id;
    expect(await codeOf(joinSpace(deps, newcomer, f.spaceId))).toBe("forbidden");
    await deps.db
      .update(schema.spaces)
      .set({ visibility: "unlisted" })
      .where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(joinSpace(deps, newcomer, f.spaceId))).toBe("forbidden");
    const rows = await deps.db
      .select()
      .from(schema.spaceMembers)
      .where(and(eq(schema.spaceMembers.spaceId, f.spaceId), eq(schema.spaceMembers.userId, newcomer)));
    expect(rows).toHaveLength(0);

    await deps.db
      .insert(schema.spaceBans)
      .values({ spaceId: f.spaceId, userId: newcomer, bannedBy: f.owner });
    expect(await codeOf(joinSpace(deps, newcomer, f.spaceId))).toBe("forbidden");
    await deps.db.update(schema.spaces).set({ visibility: "private" }).where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(joinSpace(deps, newcomer, f.spaceId))).toBe("not_found");

    await deps.db
      .update(schema.spaces)
      .set({ visibility: "public", joinPolicy: "open" })
      .where(eq(schema.spaces.id, f.spaceId));
    const later = (await signUp("open")).user.id;
    expect((await joinSpace(deps, later, f.spaceId)).role).toBe("member");
  });

  test("all member roles can list open zones; outsiders cannot read member resources", async () => {
    const f = await fixture();
    for (const actor of [f.owner, f.admin, f.member, f.guest]) {
      const { items } = await listZones(deps, actor, f.spaceId);
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((zone) => zone.privacy === "open" && zone.accessCount === 0)).toBe(true);
    }
    expect(await codeOf(listZones(deps, f.outsider, f.spaceId))).toBe("forbidden");
    await deps.db.update(schema.zones).set({ privacy: "private" }).where(eq(schema.zones.spaceId, f.spaceId));
    expect((await listZones(deps, f.member, f.spaceId)).items.every((zone) => zone.privacy === "open")).toBe(
      true,
    );
    expect((await loadSpaceMap(deps, f.spaceId)).data.zones.every((zone) => zone.privacy === "open")).toBe(
      true,
    );
    await deps.db.update(schema.spaces).set({ visibility: "private" }).where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(listZones(deps, f.outsider, f.spaceId))).toBe("not_found");
    await deps.db.update(schema.spaces).set({ deletedAt: new Date() }).where(eq(schema.spaces.id, f.spaceId));
    expect(await codeOf(listZones(deps, f.owner, f.spaceId))).toBe("not_found");
  });
});
