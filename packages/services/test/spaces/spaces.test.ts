/** Spaces, invites, members. Real Postgres, own database suffix `spaces` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { INVITE } from "@xom/core/rules";
import { templateMap } from "@xom/core/sim";
import { CreateInviteRequest } from "@xom/protocol";
import { eq } from "drizzle-orm";
import {
  AppError,
  acceptInvite,
  createInvite,
  createSpace,
  DEFAULT_CONFIG,
  getMemberSettings,
  getSpace,
  listMembers,
  listMySpaces,
  removeMember,
  revokeInvite,
  updateMemberRole,
  updateMemberSettings,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("spaces");

describe("spaces, invites, members", () => {
  test("create space makes the creator owner and lists it", async () => {
    const o = await signUp("owner");
    const s = await createSpace(deps, o.user.id, {
      name: "Xóm Test",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    expect(s).toMatchObject({ myRole: "owner", memberCount: 1, spaceLevel: 1 });
    // spec/06: one zones row per map zone, default name and settings from the template
    const zoneRows = await deps.db.select().from(schema.zones).where(eq(schema.zones.spaceId, s.spaceId));
    const mapZones = templateMap("team_office").zones;
    expect(mapZones.length).toBeGreaterThan(0);
    expect(zoneRows.map((z) => z.zoneKey).sort()).toEqual(mapZones.map((z) => z.mapKey).sort());
    for (const mz of mapZones)
      expect(zoneRows.find((z) => z.zoneKey === mz.mapKey)).toMatchObject({
        name: mz.name,
        privacy: mz.privacy,
        mode: mz.mode,
      });
    const mine = await listMySpaces(deps, o.user.id);
    expect(mine.items.map((i) => i.space.spaceId)).toContain(s.spaceId);
    expect(
      await codeOf(
        createSpace(deps, o.user.id, {
          name: "X",
          templateKey: "nope",
          visibility: "private",
          description: "",
        }),
      ),
    ).toBe("validation_failed");
  });

  test("private space is hidden from outsiders, public is visible", async () => {
    const o = await signUp("vis");
    const out = await signUp("outsider");
    const priv = await createSpace(deps, o.user.id, {
      name: "Riêng",
      templateKey: "cozy_house",
      visibility: "private",
      description: "",
    });
    const pub = await createSpace(deps, o.user.id, {
      name: "Chung",
      templateKey: "cozy_house",
      visibility: "public",
      description: "",
    });
    expect(await codeOf(getSpace(deps, priv.spaceId, out.user.id))).toBe("not_found");
    expect(await codeOf(getSpace(deps, priv.spaceId, null))).toBe("not_found");
    expect((await getSpace(deps, pub.spaceId, null)).myRole).toBeNull();
    expect((await getSpace(deps, priv.spaceId, o.user.id)).myRole).toBe("owner");
  });

  test("limit of owned spaces", async () => {
    const o = await signUp("many");
    for (let i = 0; i < DEFAULT_CONFIG.maxOwnedSpaces; i++)
      await createSpace(deps, o.user.id, {
        name: `Xóm ${i}`,
        templateKey: "club_house",
        visibility: "private",
        description: "",
      });
    expect(
      await codeOf(
        createSpace(deps, o.user.id, {
          name: "Thừa",
          templateKey: "club_house",
          visibility: "private",
          description: "",
        }),
      ),
    ).toBe("quota_exceeded");
  });

  test("invite accept: joins, idempotent, limits, expiry, revoke, ban", async () => {
    const o = await signUp("inv-owner");
    const a = await signUp("inv-a");
    const b = await signUp("inv-b");
    const c = await signUp("inv-c");
    const s = await createSpace(deps, o.user.id, {
      name: "Mời",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });

    const invite = await createInvite(deps, o.user.id, s.spaceId, {
      role: "member",
      maxUses: 2,
      expiresInHours: 1,
    });
    expect(invite.url).toBe(`http://web.test/invite/${invite.code}`);

    const m = await acceptInvite(deps, a.user.id, invite.code);
    expect(m).toMatchObject({ role: "member" });
    expect(m.user.userId).toBe(a.user.id);
    await acceptInvite(deps, a.user.id, invite.code); // again: no extra use
    await acceptInvite(deps, b.user.id, invite.code);
    expect(await codeOf(acceptInvite(deps, c.user.id, invite.code))).toBe("gone"); // max uses
    expect((await getSpace(deps, s.spaceId, o.user.id)).memberCount).toBe(3);

    const second = await createInvite(deps, o.user.id, s.spaceId, {
      role: "guest",
      maxUses: null,
      expiresInHours: 1,
    });
    clock.advance(2 * 3600 * 1000);
    expect(await codeOf(acceptInvite(deps, c.user.id, second.code))).toBe("gone"); // expired

    const third = await createInvite(deps, o.user.id, s.spaceId, {
      role: "guest",
      maxUses: null,
      expiresInHours: null,
    });
    await revokeInvite(deps, o.user.id, s.spaceId, third.inviteId);
    expect(await codeOf(acceptInvite(deps, c.user.id, third.code))).toBe("gone");
    expect(await codeOf(acceptInvite(deps, c.user.id, "no-such-code"))).toBe("not_found");

    await deps.db.insert(schema.spaceBans).values({ spaceId: s.spaceId, userId: c.user.id });
    const fourth = await createInvite(deps, o.user.id, s.spaceId, {
      role: "member",
      maxUses: null,
      expiresInHours: null,
    });
    expect(await codeOf(acceptInvite(deps, c.user.id, fourth.code))).toBe("forbidden");
  });

  test("concurrent accepts never exceed maxUses", async () => {
    const o = await signUp("cc-owner");
    const users = await Promise.all([signUp("cc"), signUp("cc"), signUp("cc"), signUp("cc")]);
    const s = await createSpace(deps, o.user.id, {
      name: "Đua",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const invite = await createInvite(deps, o.user.id, s.spaceId, {
      role: "member",
      maxUses: 2,
      expiresInHours: 1,
    });
    const res = await Promise.allSettled(users.map((u) => acceptInvite(deps, u.user.id, invite.code)));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(2);
  });

  test("role checks for invites, role changes, kicks and leaving", async () => {
    const owner = await signUp("r-owner");
    const admin = await signUp("r-admin");
    const mem = await signUp("r-member");
    const mem2 = await signUp("r-member2");
    const guest = await signUp("r-guest");
    const s = await createSpace(deps, owner.user.id, {
      name: "Vai trò",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const join = async (u: { user: { id: string } }, role: "admin" | "member" | "guest") => {
      const inv = await createInvite(deps, owner.user.id, s.spaceId, {
        role,
        maxUses: null,
        expiresInHours: 1,
      });
      await acceptInvite(deps, u.user.id, inv.code);
    };
    await join(admin, "admin");
    await join(mem, "member");
    await join(mem2, "member");
    await join(guest, "guest");

    // invites: guest cannot, admin cannot hand out admin, member can invite members
    expect(
      await codeOf(
        createInvite(deps, guest.user.id, s.spaceId, { role: "member", maxUses: null, expiresInHours: 1 }),
      ),
    ).toBe("forbidden");
    expect(
      await codeOf(
        createInvite(deps, admin.user.id, s.spaceId, { role: "admin", maxUses: null, expiresInHours: 1 }),
      ),
    ).toBe("forbidden");
    await createInvite(deps, mem.user.id, s.spaceId, { role: "member", maxUses: null, expiresInHours: 1 });

    // outsiders see nothing (spec/05 §3: private space returns not_found to avoid leaking existence)
    const outsider = await signUp("r-out");
    expect(await codeOf(listMembers(deps, outsider.user.id, s.spaceId, { limit: 10 }))).toBe("not_found");

    // set role: owner can promote, admin only member<->guest, member never
    await updateMemberRole(deps, owner.user.id, s.spaceId, mem2.user.id, "admin");
    await updateMemberRole(deps, owner.user.id, s.spaceId, mem2.user.id, "member");
    expect(await codeOf(updateMemberRole(deps, admin.user.id, s.spaceId, mem.user.id, "admin"))).toBe(
      "forbidden",
    );
    expect((await updateMemberRole(deps, admin.user.id, s.spaceId, mem.user.id, "guest")).role).toBe("guest");
    await updateMemberRole(deps, admin.user.id, s.spaceId, mem.user.id, "member");
    expect(await codeOf(updateMemberRole(deps, mem.user.id, s.spaceId, mem2.user.id, "guest"))).toBe(
      "forbidden",
    );
    expect(await codeOf(updateMemberRole(deps, admin.user.id, s.spaceId, owner.user.id, "member"))).toBe(
      "forbidden",
    );

    // listing + paging
    const page1 = await listMembers(deps, owner.user.id, s.spaceId, { limit: 2 });
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await listMembers(deps, owner.user.id, s.spaceId, { limit: 10, cursor: page1.nextCursor! });
    expect(page1.items.length + page2.items.length).toBe(5);
    expect(page2.nextCursor).toBeNull();
    expect(
      (await listMembers(deps, owner.user.id, s.spaceId, { role: "guest", limit: 10 })).items,
    ).toHaveLength(1);
    expect(await codeOf(listMembers(deps, owner.user.id, s.spaceId, { limit: 10, cursor: "bogus" }))).toBe(
      "validation_failed",
    );

    // kick: admin can kick member/guest, not owner; member cannot kick; owner cannot leave
    expect(await codeOf(removeMember(deps, mem.user.id, s.spaceId, mem2.user.id))).toBe("forbidden");
    expect(await codeOf(removeMember(deps, admin.user.id, s.spaceId, owner.user.id))).toBe("forbidden");
    await removeMember(deps, admin.user.id, s.spaceId, guest.user.id);
    expect(await codeOf(removeMember(deps, owner.user.id, s.spaceId, owner.user.id))).toBe("conflict");
    await removeMember(deps, mem2.user.id, s.spaceId, mem2.user.id); // leave
    expect((await getSpace(deps, s.spaceId, owner.user.id)).memberCount).toBe(3);
    expect(await codeOf(removeMember(deps, owner.user.id, s.spaceId, guest.user.id))).toBe("not_found");
  });

  test("invite defaults lock to core INVITE rules (100 uses, 7 days)", () => {
    const parsed = CreateInviteRequest.parse({});
    expect(parsed.maxUses).toBe(INVITE.maxUses);
    expect(parsed.expiresInHours).toBe(INVITE.defaultTtlMs / (3600 * 1000));
  });

  test("member settings: defaults, partial update, conflict, 404 outsider, max 5 pinned concurrent safe", async () => {
    const user = await signUp("ms-user");
    const outsider = await signUp("ms-outsider");
    const s = await createSpace(deps, user.user.id, {
      name: "Xóm Settings",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });

    // 1. Default settings
    const initial = await getMemberSettings(deps, s.spaceId, user.user.id);
    expect(initial).toMatchObject({
      version: 1,
      revision: 0,
      muteSpace: false,
      muteSpaceChat: false,
      pinned: false,
    });

    // 2. Non-member receives not_found
    expect(await codeOf(getMemberSettings(deps, s.spaceId, outsider.user.id))).toBe("not_found");
    expect(await codeOf(updateMemberSettings(deps, s.spaceId, outsider.user.id, { pinned: true }))).toBe(
      "not_found",
    );

    // 3. Update settings and increment revision
    const updated1 = await updateMemberSettings(deps, s.spaceId, user.user.id, {
      revision: 0,
      muteSpace: true,
      pinned: true,
    });
    expect(updated1).toMatchObject({
      version: 1,
      revision: 1,
      muteSpace: true,
      muteSpaceChat: false,
      pinned: true,
    });

    // 4. Stale revision triggers conflict
    expect(
      await codeOf(
        updateMemberSettings(deps, s.spaceId, user.user.id, {
          revision: 0,
          muteSpaceChat: true,
        }),
      ),
    ).toBe("conflict");

    // 5. Successful partial update
    const updated2 = await updateMemberSettings(deps, s.spaceId, user.user.id, {
      revision: 1,
      muteSpaceChat: true,
    });
    expect(updated2).toMatchObject({
      version: 1,
      revision: 2,
      muteSpace: true,
      muteSpaceChat: true,
      pinned: true,
    });

    // 6. Max 5 pinned spaces per user with concurrent race safety
    // User already has 1 pinned space (s). Create 3 more and pin them -> total 4 pinned.
    const spaceIds: string[] = [];
    for (let i = 2; i <= 4; i++) {
      const extraSpace = await createSpace(deps, user.user.id, {
        name: `Xóm ${i}`,
        templateKey: "team_office",
        visibility: "private",
        description: "",
      });
      spaceIds.push(extraSpace.spaceId);
      await updateMemberSettings(deps, extraSpace.spaceId, user.user.id, { pinned: true });
    }

    // Outsider creates space5 and space6, invites user
    const space5 = await createSpace(deps, outsider.user.id, {
      name: "Xóm 5",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const inv5 = await createInvite(deps, outsider.user.id, space5.spaceId, {
      role: "member",
      maxUses: 10,
      expiresInHours: 24,
    });
    await acceptInvite(deps, user.user.id, inv5.code);

    const space6 = await createSpace(deps, outsider.user.id, {
      name: "Xóm 6",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const inv6 = await createInvite(deps, outsider.user.id, space6.spaceId, {
      role: "member",
      maxUses: 10,
      expiresInHours: 24,
    });
    await acceptInvite(deps, user.user.id, inv6.code);

    // Concurrent requests trying to pin both space5 and space6 when 4 are already pinned
    // Exactly one must succeed and one must fail with validation_failed (max 5)
    const results = await Promise.allSettled([
      updateMemberSettings(deps, space5.spaceId, user.user.id, { pinned: true }),
      updateMemberSettings(deps, space6.spaceId, user.user.id, { pinned: true }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = (rejected[0] as PromiseRejectedResult).reason;
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("validation_failed");
    expect((err as AppError).message).toBe("Chỉ ghim được tối đa 5 xóm.");

    // Check listMySpaces puts pinned spaces first
    const mySpaces = await listMySpaces(deps, user.user.id);
    const pinnedCount = mySpaces.items.filter((item) => item.memberSettings.pinned).length;
    expect(pinnedCount).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(mySpaces.items[i]?.memberSettings.pinned).toBe(true);
    }
    expect(mySpaces.items[5]?.memberSettings.pinned).toBe(false);
  });
});
