/**
 * Real Postgres. Owns the database `${TEST_DB_NAME ?? "xom_services_test"}_svc` (dropped and recreated each run).
 * TEST_DATABASE_ADMIN_URL (default postgres://localhost:5432/postgres) must be able to CREATE DATABASE.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { ConsoleMailer, FakeClock, FakeIdentityProvider, HmacTokenSigner, systemIds } from "@xom/adapters";
import { templateMap } from "@xom/core/sim";
import { eq } from "drizzle-orm";
import {
  AppError,
  acceptInvite,
  authenticate,
  consumeMagicLink,
  createInvite,
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  finishGoogleLogin,
  getMe,
  getSpace,
  issueConnectionToken,
  listMembers,
  listMySpaces,
  logout,
  refreshSession,
  removeMember,
  requestMagicLink,
  revokeInvite,
  safeRedirectPath,
  startGoogleLogin,
  updateMe,
  updateMemberRole,
  verifyConnectionToken,
} from "#src/index.ts";
import { createDb, runMigrationsFor, schema } from "./db.ts";

let deps: Deps;
let close: () => Promise<void>;
const clock = new FakeClock();
const mailer = new ConsoleMailer(() => {});
const identity = new FakeIdentityProvider("http://localhost/cb");

beforeAll(async () => {
  const url = await runMigrationsFor();
  const c = createDb(url);
  close = c.close;
  deps = {
    db: c.db,
    clock,
    ids: systemIds,
    mailer,
    identity,
    signer: new HmacTokenSigner("test-signing-secret-0123456789abcdef", clock),
    config: { ...DEFAULT_CONFIG, webOrigin: "http://web.test", worldUrl: "ws://world.test/ws" },
  };
});
afterAll(async () => {
  await close?.();
});

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : `other:${String(e)}`;
  }
  return "no error";
}

let n = 0;
/** Sign a new user in through the magic link flow. */
async function signUp(label = "user") {
  n++;
  const email = `${label}${n}@ex.vn`;
  await requestMagicLink(deps, { email });
  const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
  const out = await consumeMagicLink(deps, { token });
  return { ...out, email };
}

describe("magic link", () => {
  test("is single use and creates the account", async () => {
    await requestMagicLink(deps, { email: "  Lan@Ex.vn ", redirectPath: "/s/abc" });
    const mail = mailer.sent.at(-1)!;
    expect(mail.to).toBe("lan@ex.vn");
    const token = new URL(mail.url).searchParams.get("token")!;
    const first = await consumeMagicLink(deps, { token, userAgent: "test" });
    expect(first.user.email).toBe("lan@ex.vn");
    expect(first.redirectPath).toBe("/s/abc");
    expect(first.auth.user.needsOnboarding).toBe(true);
    expect(await codeOf(consumeMagicLink(deps, { token }))).toBe("gone");
  });

  test("two concurrent consumes: exactly one wins", async () => {
    await requestMagicLink(deps, { email: "race@ex.vn" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    const results = await Promise.allSettled([
      consumeMagicLink(deps, { token }),
      consumeMagicLink(deps, { token }),
      consumeMagicLink(deps, { token }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  test("expires after 15 minutes", async () => {
    await requestMagicLink(deps, { email: "late@ex.vn" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    clock.advance(15 * 60 * 1000 + 1000);
    expect(await codeOf(consumeMagicLink(deps, { token }))).toBe("gone");
  });

  test("unknown token and unsafe redirect are rejected or dropped", async () => {
    expect(await codeOf(consumeMagicLink(deps, { token: "nope".repeat(10) }))).toBe("gone");
    await requestMagicLink(deps, { email: "redir@ex.vn", redirectPath: "//evil.com" });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    expect((await consumeMagicLink(deps, { token })).redirectPath).toBeNull();
  });

  test("at most 5 links per address per hour", async () => {
    const before = mailer.sent.length;
    const cooldown = (DEFAULT_CONFIG.magicLinkCooldownSeconds + 1) * 1000;
    for (let i = 0; i < DEFAULT_CONFIG.magicLinksPerHour; i++) {
      expect(await requestMagicLink(deps, { email: "spam@ex.vn" })).toBe(true);
      clock.advance(cooldown);
    }
    expect(mailer.sent.length - before).toBe(DEFAULT_CONFIG.magicLinksPerHour);
    expect(await requestMagicLink(deps, { email: "SPAM@ex.vn " })).toBe(false);
    clock.advance(3600_000 + 1000);
    expect(await requestMagicLink(deps, { email: "spam@ex.vn" })).toBe(true);
  });

  test("at most one link per cooldown, even when requested in parallel", async () => {
    const before = mailer.sent.length;
    const sent = await Promise.all(
      Array.from({ length: 12 }, () => requestMagicLink(deps, { email: "burst@ex.vn" })),
    );
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(mailer.sent.length - before).toBe(1);
    clock.advance((DEFAULT_CONFIG.magicLinkCooldownSeconds - 1) * 1000);
    expect(await requestMagicLink(deps, { email: "burst@ex.vn" })).toBe(false);
    clock.advance(2000);
    expect(await requestMagicLink(deps, { email: "burst@ex.vn" })).toBe(true);
    expect(mailer.sent.length - before).toBe(2);
  });

  test("same email logs into the same account", async () => {
    const a = await signUp("same");
    clock.advance((DEFAULT_CONFIG.magicLinkCooldownSeconds + 1) * 1000);
    await requestMagicLink(deps, { email: a.email });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    expect((await consumeMagicLink(deps, { token })).user.id).toBe(a.user.id);
  });
});

describe("google login", () => {
  test("upserts the user, links by verified email, binds state to the browser", async () => {
    const { url, nonce } = await startGoogleLogin(deps, { redirectPath: "/s/x" });
    const state = new URL(url).searchParams.get("state")!;
    const first = await finishGoogleLogin(deps, { code: "gg@ex.vn", state, nonce });
    expect(first.user.email).toBe("gg@ex.vn");
    expect(first.redirectPath).toBe("/s/x");

    const again = await startGoogleLogin(deps, {});
    const second = await finishGoogleLogin(deps, {
      code: "gg@ex.vn",
      state: new URL(again.url).searchParams.get("state")!,
      nonce: again.nonce,
    });
    expect(second.user.id).toBe(first.user.id);

    // wrong nonce (state replayed from another browser) and tampered state
    expect(await codeOf(finishGoogleLogin(deps, { code: "gg@ex.vn", state, nonce: "other" }))).toBe(
      "bad_request",
    );
    expect(await codeOf(finishGoogleLogin(deps, { code: "gg@ex.vn", state: `${state}x`, nonce }))).toBe(
      "bad_request",
    );
  });

  test("links to an existing email account and rejects unverified emails", async () => {
    const existing = await signUp("link");
    identity.profiles.set("code-link", {
      subject: "sub-link",
      email: existing.email,
      emailVerified: true,
      name: "Link",
      pictureUrl: null,
    });
    const s = await startGoogleLogin(deps, {});
    const out = await finishGoogleLogin(deps, {
      code: "code-link",
      state: new URL(s.url).searchParams.get("state")!,
      nonce: s.nonce,
    });
    expect(out.user.id).toBe(existing.user.id);

    identity.profiles.set("code-unverified", {
      subject: "sub-u",
      email: "u@ex.vn",
      emailVerified: false,
      name: null,
      pictureUrl: null,
    });
    const s2 = await startGoogleLogin(deps, {});
    expect(
      await codeOf(
        finishGoogleLogin(deps, {
          code: "code-unverified",
          state: new URL(s2.url).searchParams.get("state")!,
          nonce: s2.nonce,
        }),
      ),
    ).toBe("forbidden");
  });
});

describe("sessions", () => {
  test("lookup, access token, logout revokes", async () => {
    const { session, auth, user } = await signUp("sess");
    expect(await authenticate(deps, { sessionToken: session.token })).toBe(user.id);
    expect(await authenticate(deps, { bearer: auth.accessToken })).toBe(user.id);
    expect(await authenticate(deps, { sessionToken: "garbage" })).toBeNull();
    expect(await authenticate(deps, {})).toBeNull();
    await logout(deps, session.token);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
  });

  test("expires after the session TTL", async () => {
    const { session } = await signUp("exp");
    clock.advance((DEFAULT_CONFIG.sessionTtlSeconds + 1) * 1000);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
  });

  test("access token expires after 15 minutes", async () => {
    const { auth } = await signUp("acc");
    clock.advance(DEFAULT_CONFIG.accessTokenTtlSeconds * 1000 + 1000);
    expect(await authenticate(deps, { bearer: auth.accessToken })).toBeNull();
  });

  test("refresh rotates; reusing the old token revokes the family", async () => {
    const { session } = await signUp("rot");
    const next = await refreshSession(deps, session.token);
    expect(next.session.token).not.toBe(session.token);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
    expect(await authenticate(deps, { sessionToken: next.session.token })).not.toBeNull();
    expect(await codeOf(refreshSession(deps, session.token))).toBe("unauthenticated");
    expect(await authenticate(deps, { sessionToken: next.session.token })).toBeNull();
  });

  test("the cookie value is not stored in clear", async () => {
    const { session } = await signUp("hash");
    const rows = await deps.db.select().from(schema.refreshTokens);
    expect(rows.some((r) => r.tokenHash === session.token)).toBe(false);
  });
});

describe("safeRedirectPath", () => {
  const origin = "http://web.test";
  test("rejects anything that could leave the web origin", () => {
    for (const bad of [
      "//evil.com",
      "/\\evil.com",
      "/%09/evil.com",
      "\t//evil.com",
      "https://evil.com",
      "http://web.test.evil.com/x",
      "javascript:alert(1)",
      "/ok\n//evil.com",
      "",
    ])
      expect(safeRedirectPath(bad, origin)).toBeNull();
    expect(safeRedirectPath(null, origin)).toBeNull();
  });
  test("keeps a normal path with query and hash", () => {
    expect(safeRedirectPath("/s/abc?x=1#y", origin)).toBe("/s/abc?x=1#y");
    expect(safeRedirectPath("http://web.test/s/abc", origin)).toBe("/s/abc");
  });
});

describe("profile photo", () => {
  test("only the user's own key prefix is accepted (no IDOR)", async () => {
    const a = await signUp("photo-a");
    const b = await signUp("photo-b");
    const keyA = `users/${a.user.id}/photo/${systemIds.uuid()}.webp`;
    expect((await updateMe(deps, a.user.id, { photoKey: keyA })).photoKey).toBe(keyA);
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: keyA }))).toBe("validation_failed");
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: "users/x/../../etc/passwd" }))).toBe(
      "validation_failed",
    );
    expect((await updateMe(deps, a.user.id, { photoKey: null })).photoKey).toBeNull();
  });
});

describe("profile", () => {
  test("get and update, handle collisions", async () => {
    const a = await signUp("pa");
    const b = await signUp("pb");
    const me = await updateMe(deps, a.user.id, {
      displayName: "Lan Anh",
      bio: "xin chào",
      handle: "lan_anh",
    });
    expect(me).toMatchObject({ displayName: "Lan Anh", bio: "xin chào", handle: "lan_anh" });
    expect((await getMe(deps, a.user.id)).handle).toBe("lan_anh");
    expect(await codeOf(updateMe(deps, b.user.id, { handle: "lan_anh" }))).toBe("handle_taken");
  });
});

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

    // outsiders see nothing
    const outsider = await signUp("r-out");
    expect(await codeOf(listMembers(deps, outsider.user.id, s.spaceId, { limit: 10 }))).toBe("forbidden");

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
      "bad_request",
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
});

describe("connection token", () => {
  async function setup() {
    const o = await signUp("ct-owner");
    const s = await createSpace(deps, o.user.id, {
      name: "Kết nối",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    return { o, s };
  }

  test("issue returns worldUrl and expiry 30 s ahead; verify consumes once", async () => {
    const { o, s } = await setup();
    const t = await issueConnectionToken(deps, o.user.id, s.spaceId);
    expect(t.worldUrl).toBe("ws://world.test/ws");
    expect(new Date(t.expiresAt).getTime() - clock.now().getTime()).toBe(30_000);
    // world only needs db + clock
    const ok = await verifyConnectionToken({ db: deps.db, clock }, t.connectionToken);
    expect(ok).toEqual({ userId: o.user.id, spaceId: s.spaceId, role: "owner" });
    expect(await codeOf(verifyConnectionToken(deps, t.connectionToken))).toBe("unauthenticated");
  });

  test("concurrent verify: exactly one wins", async () => {
    const { o, s } = await setup();
    const t = await issueConnectionToken(deps, o.user.id, s.spaceId);
    const res = await Promise.allSettled(
      [1, 2, 3, 4].map(() => verifyConnectionToken(deps, t.connectionToken)),
    );
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  test("expires after 30 seconds", async () => {
    const { o, s } = await setup();
    const t = await issueConnectionToken(deps, o.user.id, s.spaceId);
    clock.advance(29_000);
    const fresh = await issueConnectionToken(deps, o.user.id, s.spaceId);
    clock.advance(1_001);
    expect(await codeOf(verifyConnectionToken(deps, t.connectionToken))).toBe("unauthenticated");
    expect((await verifyConnectionToken(deps, fresh.connectionToken)).userId).toBe(o.user.id);
  });

  test("non-members cannot get a token; removed or banned members cannot use one", async () => {
    const { o, s } = await setup();
    const out = await signUp("ct-out");
    expect(await codeOf(issueConnectionToken(deps, out.user.id, s.spaceId))).toBe("forbidden");
    expect(await codeOf(issueConnectionToken(deps, o.user.id, "0194d6c0-0000-7000-8000-000000000000"))).toBe(
      "not_found",
    );

    const inv = await createInvite(deps, o.user.id, s.spaceId, {
      role: "member",
      maxUses: null,
      expiresInHours: 1,
    });
    await acceptInvite(deps, out.user.id, inv.code);
    const t = await issueConnectionToken(deps, out.user.id, s.spaceId);
    await removeMember(deps, o.user.id, s.spaceId, out.user.id);
    expect(await codeOf(verifyConnectionToken(deps, t.connectionToken))).toBe("unauthenticated");
    expect(await codeOf(verifyConnectionToken(deps, "never-issued"))).toBe("unauthenticated");
  });

  test("only the hash is stored", async () => {
    const { o, s } = await setup();
    const t = await issueConnectionToken(deps, o.user.id, s.spaceId);
    const rows = await deps.db.select().from(schema.connectionTokens);
    expect(rows.some((r) => r.tokenHash === t.connectionToken)).toBe(false);
  });
});
