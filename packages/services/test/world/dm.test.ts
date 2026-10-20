/** checkDm: loads the recipient's privacy.dmFrom and the facts it needs. Real Postgres, suffix `world_dm`. */
import { describe, expect, test } from "bun:test";
import { acceptInvite, checkDm, createInvite, createSpace } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("world_dm");

async function setDmFrom(userId: string, dmFrom: string) {
  await deps.db
    .insert(schema.userSettings)
    .values({ userId, settings: { privacy: { dmFrom } } })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { settings: { privacy: { dmFrom } } } });
}

describe("checkDm", () => {
  test("unknown or deleted recipient: not_found", async () => {
    const a = await signUp("dm-a");
    const b = await signUp("dm-b");
    expect(await checkDm(deps, a.user.id, "0194d6c0-0000-7000-8000-000000000000")).toBe("not_found");
    const { eq } = await import("drizzle-orm");
    await deps.db.update(schema.users).set({ deletedAt: new Date() }).where(eq(schema.users.id, b.user.id));
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("not_found");
  });

  test("default shared_spaces: forbidden until they share a space", async () => {
    const a = await signUp("dm-a");
    const b = await signUp("dm-b");
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("forbidden");
    const s = await createSpace(deps, a.user.id, {
      name: "Chung",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const inv = await createInvite(deps, a.user.id, s.spaceId, {
      role: "member",
      maxUses: null,
      expiresInHours: 1,
    });
    await acceptInvite(deps, b.user.id, inv.code);
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("ok");
  });

  test("everyone: ok; nobody: forbidden", async () => {
    const a = await signUp("dm-a");
    const b = await signUp("dm-b");
    await setDmFrom(b.user.id, "everyone");
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("ok");
    await setDmFrom(b.user.id, "nobody");
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("forbidden");
  });

  test("following: only when the recipient follows the sender", async () => {
    const a = await signUp("dm-a");
    const b = await signUp("dm-b");
    await setDmFrom(b.user.id, "following");
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("forbidden");
    // sender follows recipient: wrong direction
    await deps.db.insert(schema.follows).values({
      id: crypto.randomUUID(),
      followerId: a.user.id,
      targetKind: "user",
      targetUserId: b.user.id,
    });
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("forbidden");
    await deps.db.insert(schema.follows).values({
      id: crypto.randomUUID(),
      followerId: b.user.id,
      targetKind: "user",
      targetUserId: a.user.id,
    });
    expect(await checkDm(deps, a.user.id, b.user.id)).toBe("ok");
  });
});
