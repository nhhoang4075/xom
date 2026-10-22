/** Connection token. Real Postgres, own database suffix `world_connection_token` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import {
  acceptInvite,
  createInvite,
  createSpace,
  issueConnectionToken,
  removeMember,
  verifyConnectionToken,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("world_connection_token");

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
    expect(await codeOf(issueConnectionToken(deps, out.user.id, s.spaceId))).toBe("not_found");
    const pubSpace = await createSpace(deps, o.user.id, {
      name: "Xóm công khai",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    expect(await codeOf(issueConnectionToken(deps, out.user.id, pubSpace.spaceId))).toBe("forbidden");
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
