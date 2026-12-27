import { describe, expect, spyOn, test } from "bun:test";
import { endpointById } from "@xom/protocol";
import { type BusEvent, MemberLeftEvent } from "@xom/protocol/bus";
import { and, eq, sql } from "drizzle-orm";
import {
  acceptInvite,
  banMember,
  createInvite,
  createJoinRequest,
  createSpace,
  getMyJoinRequest,
  getRole,
  issueConnectionToken,
  joinSpace,
  listSpaceBans,
  unbanMember,
  verifyConnectionToken,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp, codeOf } = useServices("bans");
const { spaceMembers, spaceBans, spaces, zones, zoneAccess } = schema;
const query = (value: unknown = {}) => endpointById("listSpaceBans").query.parse(value);

async function fixture() {
  const owner = (await signUp("owner")).user.id;
  const admin = (await signUp("admin")).user.id;
  const member = (await signUp("member")).user.id;
  const guest = (await signUp("guest")).user.id;
  const outsider = (await signUp("outsider")).user.id;
  const space = await createSpace(deps, owner, {
    name: "Xóm kiểm duyệt",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const spaceId = space.spaceId;
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: admin, role: "admin" },
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);
  const invite = await createInvite(deps, owner, spaceId, {
    role: "member",
    maxUses: 100,
    expiresInHours: 24,
  });
  return { owner, admin, member, guest, outsider, spaceId, invite };
}

describe("F-ADM-05 bans", () => {
  test("publishes member.left only after commit, clears zone access, logs a bus failure and still succeeds", async () => {
    const f = await fixture();
    const [zone] = await deps.db.select().from(zones).where(eq(zones.spaceId, f.spaceId));
    await deps.db.insert(zoneAccess).values({ zoneId: zone!.id, userId: f.member, grantedBy: f.owner });
    let calls = 0;
    const eventBus = {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async (event: Parameters<typeof deps.eventBus.publish>[0]) => {
        const parsed = MemberLeftEvent.parse(event);
        expect(parsed.spaceId).toBe(f.spaceId);
        expect(parsed.data).toEqual({ userId: f.member, reason: "banned" });
        expect(await getRole(deps, f.spaceId, f.member)).toBeNull();
        expect(await deps.db.select().from(zoneAccess).where(eq(zoneAccess.userId, f.member))).toHaveLength(
          0,
        );
        if (++calls === 1) throw new Error("bus unavailable");
      },
    };
    const logged = spyOn(console, "error").mockImplementation(() => {});
    try {
      await banMember({ ...deps, eventBus }, f.owner, f.spaceId, { userId: f.member });
      expect(logged).toHaveBeenCalledTimes(1);
    } finally {
      logged.mockRestore();
    }
    expect(await getRole(deps, f.spaceId, f.member)).toBeNull();
    await banMember({ ...deps, eventBus }, f.owner, f.spaceId, { userId: f.member });
    expect(calls).toBe(2);
  });
  test("role matrix: only owner/admin may ban a lower role; nobody may ban owner or self", async () => {
    const f = await fixture();
    const roles = ["owner", "admin", "member", "guest"] as const;
    const allowed = new Set(["owner:admin", "owner:member", "owner:guest", "admin:member", "admin:guest"]);
    for (const actor of roles)
      for (const target of roles) {
        const result = await codeOf(
          banMember(deps, f[actor], f.spaceId, { userId: f[target], reason: "Spam" }),
        );
        if (allowed.has(`${actor}:${target}`)) {
          expect(result).toBe("no error");
          expect(await getRole(deps, f.spaceId, f[target])).toBeNull();
          await unbanMember(deps, f.owner, f.spaceId, f[target]);
          await deps.db.insert(spaceMembers).values({ spaceId: f.spaceId, userId: f[target], role: target });
        } else {
          expect(result).toBe("forbidden");
          expect(await getRole(deps, f.spaceId, f[target])).toBe(target);
        }
      }
  });

  test("ban removes membership, blocks invites and old connection tokens; unban permits joining again", async () => {
    const f = await fixture();
    const token = await issueConnectionToken(deps, f.member, f.spaceId);
    await banMember(deps, f.admin, f.spaceId, { userId: f.member, reason: "Spam" });
    expect(await codeOf(acceptInvite(deps, f.member, f.invite.code))).toBe("forbidden");
    expect(await codeOf(verifyConnectionToken(deps, token.connectionToken))).toBe("unauthenticated");
    expect(await getRole(deps, f.spaceId, f.member)).toBeNull();
    await banMember(deps, f.owner, f.spaceId, { userId: f.member, reason: "Khác" });
    const bans = await deps.db.select().from(spaceBans).where(eq(spaceBans.spaceId, f.spaceId));
    expect(bans).toHaveLength(1);
    expect(bans[0]).toMatchObject({ bannedBy: f.admin, reason: "Spam" });
    for (const actor of [f.member, f.guest])
      expect(await codeOf(unbanMember(deps, actor, f.spaceId, f.member))).not.toBe("no error");
    await unbanMember(deps, f.admin, f.spaceId, f.member);
    await unbanMember(deps, f.admin, f.spaceId, f.member);
    expect(await getRole(deps, f.spaceId, f.member)).toBeNull();
    expect((await acceptInvite(deps, f.member, f.invite.code)).role).toBe("member");
  });

  test("outsiders cannot mutate bans; missing/private/deleted spaces stay hidden", async () => {
    const f = await fixture();
    expect(await codeOf(banMember(deps, f.outsider, f.spaceId, { userId: f.member }))).toBe("not_found");
    expect(await codeOf(unbanMember(deps, f.outsider, f.spaceId, f.member))).toBe("not_found");
    expect(await codeOf(banMember(deps, f.owner, f.spaceId, { userId: deps.ids.uuid() }))).toBe("not_found");
    await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, f.spaceId));
    expect(await codeOf(banMember(deps, f.outsider, f.spaceId, { userId: f.member }))).toBe("forbidden");
    await deps.db.update(spaces).set({ deletedAt: new Date() }).where(eq(spaces.id, f.spaceId));
    expect(await codeOf(banMember(deps, f.owner, f.spaceId, { userId: f.member }))).toBe("not_found");
    expect(await codeOf(unbanMember(deps, f.owner, f.spaceId, f.member))).toBe("not_found");
  });

  test("a person who is not a member can be banned, and their pending join request is cancelled", async () => {
    const f = await fixture();
    await deps.db
      .update(spaces)
      .set({ visibility: "public", joinPolicy: "approval" })
      .where(eq(spaces.id, f.spaceId));
    await createJoinRequest(deps, f.outsider, f.spaceId);
    const events: BusEvent[] = [];
    const eventBus = {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async (event: BusEvent) => void events.push(event),
    };
    await banMember({ ...deps, eventBus }, f.admin, f.spaceId, { userId: f.outsider });
    expect((await getMyJoinRequest(deps, f.outsider, f.spaceId)).state).toBe("cancelled");
    expect(events.map((event) => event.type)).toEqual(["member.left", "join.resolved"]);
    expect(await codeOf(createJoinRequest(deps, f.outsider, f.spaceId))).toBe("forbidden");
    expect(await codeOf(acceptInvite(deps, f.outsider, f.invite.code))).toBe("forbidden");
  });

  test("owner and admin list bans newest first with a cursor, nobody else can", async () => {
    const f = await fixture();
    await deps.db.insert(spaceBans).values([
      {
        spaceId: f.spaceId,
        userId: f.outsider,
        bannedBy: f.owner,
        reason: "Spam",
        createdAt: sql`'2026-10-20T00:00:00.000001Z'::timestamptz`,
      },
      {
        spaceId: f.spaceId,
        userId: f.member,
        bannedBy: null,
        createdAt: sql`'2026-10-20T00:00:00.000002Z'::timestamptz`,
      },
    ]);
    const first = await listSpaceBans(deps, f.admin, f.spaceId, query({ limit: 1 }));
    expect(first.items).toMatchObject([{ user: { userId: f.member }, bannedBy: null, reason: null }]);
    const next = await listSpaceBans(
      deps,
      f.owner,
      f.spaceId,
      query({ limit: 1, cursor: first.nextCursor ?? undefined }),
    );
    expect(next.items).toMatchObject([
      { user: { userId: f.outsider }, bannedBy: { userId: f.owner }, reason: "Spam" },
    ]);
    expect(next.nextCursor).toBeNull();
    expect(await codeOf(listSpaceBans(deps, f.guest, f.spaceId, query()))).toBe("forbidden");
    expect(await codeOf(listSpaceBans(deps, f.outsider, f.spaceId, query()))).toBe("not_found");
  });

  test("a failed membership removal rolls back the ban insert", async () => {
    const f = await fixture();
    let published = false;
    const eventBus = {
      subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
      publish: async () => {
        published = true;
      },
    };
    await deps.db.execute(
      sql`CREATE FUNCTION reject_ban_test_removal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test removal failure'; END $$`,
    );
    await deps.db.execute(
      sql`CREATE TRIGGER reject_ban_test_removal BEFORE DELETE ON space_members FOR EACH ROW EXECUTE FUNCTION reject_ban_test_removal()`,
    );
    try {
      await expect(
        banMember({ ...deps, eventBus }, f.owner, f.spaceId, { userId: f.member }),
      ).rejects.toThrow();
      expect(published).toBe(false);
      expect(await getRole(deps, f.spaceId, f.member)).toBe("member");
      expect(await deps.db.select().from(spaceBans).where(eq(spaceBans.spaceId, f.spaceId))).toHaveLength(0);
    } finally {
      await deps.db.execute(sql`DROP TRIGGER reject_ban_test_removal ON space_members`);
      await deps.db.execute(sql`DROP FUNCTION reject_ban_test_removal()`);
    }
  });

  test("acceptInvite checks the ban before the existing membership", async () => {
    const f = await fixture();
    await deps.db.insert(spaceBans).values({ spaceId: f.spaceId, userId: f.member, bannedBy: f.owner });
    expect(await getRole(deps, f.spaceId, f.member)).toBe("member");
    expect(await codeOf(acceptInvite(deps, f.member, f.invite.code))).toBe("forbidden");
  });

  test("acceptInvite waits for the spaces row lock and then sees the ban committed under it", async () => {
    const f = await fixture();
    let lockTaken!: () => void;
    const locked = new Promise<void>((resolve) => {
      lockTaken = resolve;
    });
    let releaseLock!: () => void;
    const released = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const holder = deps.db.transaction(async (tx) => {
      await tx.select().from(spaces).where(eq(spaces.id, f.spaceId)).for("update");
      lockTaken();
      await released;
      await tx.insert(spaceBans).values({ spaceId: f.spaceId, userId: f.outsider, bannedBy: f.owner });
    });
    await locked;
    let settled = false;
    const accept = codeOf(acceptInvite(deps, f.outsider, f.invite.code)).then((code) => {
      settled = true;
      return code;
    });
    await Bun.sleep(300);
    expect(settled).toBe(false);
    releaseLock();
    await holder;
    expect(await accept).toBe("forbidden");
    expect(await getRole(deps, f.spaceId, f.outsider)).toBeNull();
    expect(
      await deps.db
        .select()
        .from(spaceBans)
        .where(and(eq(spaceBans.spaceId, f.spaceId), eq(spaceBans.userId, f.outsider))),
    ).toHaveLength(1);
  });
  test("joinSpace checks the ban before the existing membership", async () => {
    const f = await fixture();
    await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, f.spaceId));
    await deps.db.insert(spaceBans).values({ spaceId: f.spaceId, userId: f.member, bannedBy: f.owner });
    expect(await getRole(deps, f.spaceId, f.member)).toBe("member");
    expect(await codeOf(joinSpace(deps, f.member, f.spaceId))).toBe("forbidden");
  });

  test("joinSpace waits for the spaces row lock and then sees the ban committed under it", async () => {
    const f = await fixture();
    await deps.db.update(spaces).set({ visibility: "public" }).where(eq(spaces.id, f.spaceId));
    let lockTaken!: () => void;
    const locked = new Promise<void>((resolve) => {
      lockTaken = resolve;
    });
    let releaseLock!: () => void;
    const released = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const holder = deps.db.transaction(async (tx) => {
      await tx.select().from(spaces).where(eq(spaces.id, f.spaceId)).for("update");
      lockTaken();
      await released;
      await tx.insert(spaceBans).values({ spaceId: f.spaceId, userId: f.outsider, bannedBy: f.owner });
    });
    await locked;
    let settled = false;
    const join = codeOf(joinSpace(deps, f.outsider, f.spaceId)).then((code) => {
      settled = true;
      return code;
    });
    await Bun.sleep(300);
    expect(settled).toBe(false);
    releaseLock();
    await holder;
    expect(await join).toBe("forbidden");
    expect(await getRole(deps, f.spaceId, f.outsider)).toBeNull();
  });
});
