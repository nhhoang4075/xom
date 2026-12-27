import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  createSpace,
  enterAsGuest,
  issueAccessToken,
  refreshSession,
  verifyAccessToken,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("guest");

describe("F-ACC-02: guest entry", () => {
  test("creates a no-email guest member with an absolute 24-hour expiry and no wallet", async () => {
    const ownerId = (await signUp("owner")).user.id;
    const space = await createSpace(deps, ownerId, {
      name: "Public guest space",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    const createdAt = clock.now();

    const out = await enterAsGuest(deps, { spaceId: space.spaceId });
    const membership = await deps.db
      .select()
      .from(schema.spaceMembers)
      .where(eq(schema.spaceMembers.userId, out.user.id));
    const wallets = await deps.db.select().from(schema.wallets).where(eq(schema.wallets.userId, out.user.id));

    expect(out.user.email).toBeNull();
    expect(out.user.displayName).toBe("Khách");
    expect(out.user.guestExpiresAt).toEqual(new Date(createdAt.getTime() + 24 * 60 * 60 * 1000));
    expect(out.auth.user.email).toBeNull();
    expect(membership.map(({ role }) => role)).toEqual(["guest"]);
    expect(wallets).toEqual([]);
  });

  test("refuses a non-public xóm", async () => {
    const ownerId = (await signUp("owner")).user.id;
    const space = await createSpace(deps, ownerId, {
      name: "Unlisted guest space",
      templateKey: "team_office",
      visibility: "unlisted",
      description: "",
    });

    expect(await codeOf(enterAsGuest(deps, { spaceId: space.spaceId }))).toBe("not_found");
  });

  test("keeps the existing approval join policy for public xóm", async () => {
    const ownerId = (await signUp("owner")).user.id;
    const space = await createSpace(deps, ownerId, {
      name: "Approval guest space",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    await deps.db
      .update(schema.spaces)
      .set({ joinPolicy: "approval" })
      .where(eq(schema.spaces.id, space.spaceId));

    expect(await codeOf(enterAsGuest(deps, { spaceId: space.spaceId }))).toBe("forbidden");
  });

  test("refuses access and refresh at the absolute expiry time", async () => {
    const ownerId = (await signUp("owner")).user.id;
    const space = await createSpace(deps, ownerId, {
      name: "Expiring guest space",
      templateKey: "team_office",
      visibility: "public",
      description: "",
    });
    const out = await enterAsGuest(deps, { spaceId: space.spaceId });
    const expiresAt = out.user.guestExpiresAt!;

    clock.set(new Date(expiresAt.getTime() - 1000));
    const accessToken = await issueAccessToken(deps, out.user.id);
    clock.set(expiresAt);

    expect(await codeOf(verifyAccessToken(deps, accessToken.accessToken))).toBe("unauthenticated");
    expect(await codeOf(refreshSession(deps, out.session.token))).toBe("unauthenticated");
  });
});
