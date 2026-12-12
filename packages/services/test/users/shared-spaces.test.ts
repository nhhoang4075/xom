import { describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { getProfile } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, signUp } = useServices("profile_shared_spaces");

async function createSpace(name: string, ownerId: string) {
  const spaceId = await makeSpace(deps.db, ownerId);
  await deps.db.update(schema.spaces).set({ name }).where(eq(schema.spaces.id, spaceId));
  return spaceId;
}

async function addMember(spaceId: string, userId: string, createdAt?: Date) {
  await deps.db
    .insert(schema.spaceMembers)
    .values({ spaceId, userId, role: "member", ...(createdAt ? { createdAt } : {}) });
}

async function addSharedSpace(
  name: string,
  ownerId: string,
  viewerId: string,
  profileUserId: string,
  viewerCreatedAt?: Date,
) {
  const spaceId = await createSpace(name, ownerId);
  await addMember(spaceId, viewerId, viewerCreatedAt);
  await addMember(spaceId, profileUserId);
  return spaceId;
}

describe("profile shared spaces", () => {
  test("lists shared spaces by the viewer's membership join time and excludes non-shared spaces", async () => {
    const viewer = await signUp("shared-viewer");
    const profileUser = await signUp("shared-profile");
    const olderOwner = await signUp("shared-older-owner");
    const newerOwner = await signUp("shared-newer-owner");
    const viewerOnlyOwner = await signUp("shared-viewer-only-owner");
    const profileOnlyOwner = await signUp("shared-profile-only-owner");
    const older = await addSharedSpace(
      "Older shared space",
      olderOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
      new Date("2026-01-01T00:00:00.000Z"),
    );
    const newer = await addSharedSpace(
      "Newer shared space",
      newerOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
      new Date("2026-06-01T00:00:00.000Z"),
    );
    const viewerOnly = await createSpace("Viewer-only space", viewerOnlyOwner.user.id);
    await addMember(viewerOnly, viewer.user.id);
    const profileOnly = await createSpace("Profile-only space", profileOnlyOwner.user.id);
    await addMember(profileOnly, profileUser.user.id);

    const profile = await getProfile({ db: deps.db }, profileUser.user.handle, viewer.user.id);

    expect(profile.sharedSpaces).toEqual([
      { spaceId: newer, name: "Newer shared space", lastVisitedAt: null },
      { spaceId: older, name: "Older shared space", lastVisitedAt: null },
    ]);
  });

  test("returns an empty list for the profile owner and anonymous viewers", async () => {
    const viewer = await signUp("self-viewer");
    const profileUser = await signUp("self-profile");
    const unrelatedUser = await signUp("unrelated");
    const owner = await signUp("self-space-owner");
    await addSharedSpace("Self shared space", owner.user.id, viewer.user.id, profileUser.user.id);

    expect((await getProfile({ db: deps.db }, viewer.user.handle, viewer.user.id)).sharedSpaces).toEqual([]);
    expect((await getProfile({ db: deps.db }, profileUser.user.handle, null)).sharedSpaces).toEqual([]);
    expect(
      (await getProfile({ db: deps.db }, unrelatedUser.user.handle, viewer.user.id)).sharedSpaces,
    ).toEqual([]);
  });

  test("excludes removed and banned memberships for either person", async () => {
    const viewer = await signUp("membership-viewer");
    const profileUser = await signUp("membership-profile");
    const activeOwner = await signUp("membership-active-owner");
    const removedOwner = await signUp("membership-removed-owner");
    const profileBannedOwner = await signUp("profile-ban-owner");
    const viewerBannedOwner = await signUp("viewer-ban-owner");
    const active = await addSharedSpace(
      "Active shared space",
      activeOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
    );
    const removed = await addSharedSpace(
      "Removed shared space",
      removedOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
    );
    const profileBanned = await addSharedSpace(
      "Profile-banned shared space",
      profileBannedOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
    );
    const viewerBanned = await addSharedSpace(
      "Viewer-banned shared space",
      viewerBannedOwner.user.id,
      viewer.user.id,
      profileUser.user.id,
    );
    await deps.db
      .delete(schema.spaceMembers)
      .where(
        and(eq(schema.spaceMembers.spaceId, removed), eq(schema.spaceMembers.userId, profileUser.user.id)),
      );
    await deps.db.insert(schema.spaceBans).values([
      { spaceId: profileBanned, userId: profileUser.user.id },
      { spaceId: viewerBanned, userId: viewer.user.id },
    ]);

    const profile = await getProfile({ db: deps.db }, profileUser.user.handle, viewer.user.id);

    expect(profile.sharedSpaces).toEqual([
      { spaceId: active, name: "Active shared space", lastVisitedAt: null },
    ]);
  });
});
