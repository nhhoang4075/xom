import { describe, expect, spyOn, test } from "bun:test";
import type { PresenceRecord } from "@xom/core/ports/presence-store";
import { eq } from "drizzle-orm";
import { follow, listOnlineFriends, unfollow, updateUserSettings } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock } = useServices("social_online_friends");

async function befriend(a: string, b: string) {
  await follow(deps, a, "user", b);
  await follow(deps, b, "user", a);
}

async function makeFriend(viewerId: string, name: string) {
  const userId = await makeUser(deps.db, name);
  await befriend(viewerId, userId);
  return userId;
}

async function openSpace(ownerId: string, name: string, visibility: "public" | "unlisted" | "private") {
  const spaceId = await makeSpace(deps.db, ownerId);
  await deps.db.update(schema.spaces).set({ name, visibility }).where(eq(schema.spaces.id, spaceId));
  return spaceId;
}

const join = (spaceId: string, userId: string) =>
  deps.db.insert(schema.spaceMembers).values({ spaceId, userId });

const enter = (spaceId: string, userId: string, record: Partial<PresenceRecord> = {}) =>
  deps.presenceStore.set(spaceId, userId, { state: "online", connectedAt: clock.now().getTime(), ...record });

const showTo = (userId: string, presenceVisibleTo: "everyone" | "friends" | "shared_spaces" | "nobody") =>
  updateUserSettings(deps, userId, { privacy: { presenceVisibleTo } });

async function seen(viewerId: string) {
  const { items } = await listOnlineFriends(deps, viewerId);
  return Object.fromEntries(items.map(({ user, spaceName }) => [user.userId, spaceName]));
}

async function onlineFriend(visibility: "public" | "private" = "private") {
  const viewer = await makeUser(deps.db, "viewer");
  const host = await makeUser(deps.db, "host");
  const friend = await makeFriend(viewer, "friend");
  const spaceId = await openSpace(host, "Study", visibility);
  await join(spaceId, friend);
  if (visibility === "private") await join(spaceId, viewer);
  await enter(spaceId, friend);

  async function duringLookup(change: () => Promise<unknown>) {
    const read = deps.presenceStore.getMany.bind(deps.presenceStore);
    const lookup = spyOn(deps.presenceStore, "getMany").mockImplementationOnce(async (id, users) => {
      const records = await read(id, users);
      await change();
      return records;
    });
    try {
      const { items } = await listOnlineFriends(deps, viewer);
      expect(lookup).toHaveBeenCalledTimes(1);
      return items;
    } finally {
      lookup.mockRestore();
    }
  }

  return { viewer, host, friend, spaceId, duringLookup };
}

describe("online friends privacy during presence lookup", () => {
  test("switching to nobody hides the friend but leaves an eligible friend visible", async () => {
    const { viewer, friend, spaceId, duringLookup } = await onlineFriend();
    const other = await makeFriend(viewer, "other");
    await join(spaceId, other);
    await enter(spaceId, other);
    const items = await duringLookup(() => showTo(friend, "nobody"));
    expect(items.map(({ user }) => user.userId)).toEqual([other]);
    expect(items[0]).toMatchObject({ spaceId, spaceName: "Study" });
  });

  test("losing private membership hides both space fields", async () => {
    const { viewer, friend, duringLookup } = await onlineFriend();
    const items = await duringLookup(() =>
      deps.db.delete(schema.spaceMembers).where(eq(schema.spaceMembers.userId, viewer)),
    );
    expect(items).toMatchObject([{ user: { userId: friend }, spaceId: null, spaceName: null }]);
  });

  test("a public space becoming private hides both space fields from a non-member", async () => {
    const { friend, spaceId, duringLookup } = await onlineFriend("public");
    const items = await duringLookup(() =>
      deps.db.update(schema.spaces).set({ visibility: "private" }).where(eq(schema.spaces.id, spaceId)),
    );
    expect(items).toMatchObject([{ user: { userId: friend }, spaceId: null, spaceName: null }]);
  });

  test("unfollowing hides the former friend even with an everyone audience", async () => {
    const { viewer, friend, duringLookup } = await onlineFriend();
    await showTo(friend, "everyone");
    expect(await duringLookup(() => unfollow(deps, friend, "user", viewer))).toEqual([]);
  });

  test("a viewer ban removes the last shared space for shared_spaces", async () => {
    const { viewer, friend, host, spaceId, duringLookup } = await onlineFriend();
    await showTo(friend, "shared_spaces");
    const items = await duringLookup(() =>
      deps.db.insert(schema.spaceBans).values({ spaceId, userId: viewer, bannedBy: host }),
    );
    expect(items).toEqual([]);
  });

  test("a friend ban invalidates cached presence in the space", async () => {
    const { friend, host, spaceId, duringLookup } = await onlineFriend();
    const items = await duringLookup(() =>
      deps.db.insert(schema.spaceBans).values({ spaceId, userId: friend, bannedBy: host }),
    );
    expect(items).toEqual([]);
  });

  test("deleting the space invalidates cached presence", async () => {
    const { spaceId, duringLookup } = await onlineFriend();
    const items = await duringLookup(() =>
      deps.db.update(schema.spaces).set({ deletedAt: clock.now() }).where(eq(schema.spaces.id, spaceId)),
    );
    expect(items).toEqual([]);
  });

  test("a deletion request hides the profile during and after the lookup", async () => {
    const { viewer, friend, duringLookup } = await onlineFriend();
    const items = await duringLookup(() =>
      deps.db
        .update(schema.users)
        .set({ deletionRequestedAt: clock.now() })
        .where(eq(schema.users.id, friend)),
    );
    expect((await listOnlineFriends(deps, viewer)).items).toEqual([]);
    expect(items).toEqual([]);
  });
});

describe("listOnlineFriends", () => {
  test("only mutual follows who have a presence record are listed, with the space name only", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const friend = await makeFriend(viewer, "friend");
    const offline = await makeFriend(viewer, "offline");
    const followed = await makeUser(deps.db, "followed");
    const fan = await makeUser(deps.db, "fan");
    await follow(deps, viewer, "user", followed);
    await follow(deps, fan, "user", viewer);
    const spaceId = await openSpace(friend, "Nhóm CTDL", "public");
    for (const userId of [offline, followed, fan]) await join(spaceId, userId);

    expect(await listOnlineFriends(deps, viewer)).toEqual({ items: [] });

    await enter(spaceId, friend, { zoneId: "room-a", activity: "focusing" });
    await enter(spaceId, followed);
    await enter(spaceId, fan);
    const { items } = await listOnlineFriends(deps, viewer);
    expect(items).toEqual([
      {
        user: { userId: friend, handle: expect.any(String), displayName: "friend", photoKey: null },
        spaceId,
        spaceName: "Nhóm CTDL",
      },
    ]);
  });

  test("each presenceVisibleTo value decides who appears, and a missing value means friends", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const host = await makeUser(deps.db, "host");
    const together = await openSpace(host, "Xóm chung", "public");
    const elsewhere = await openSpace(host, "Xóm khác", "public");
    await join(together, viewer);

    const unset = await makeFriend(viewer, "unset");
    const everyone = await makeFriend(viewer, "everyone");
    const friends = await makeFriend(viewer, "friends");
    const sharing = await makeFriend(viewer, "sharing");
    const apart = await makeFriend(viewer, "apart");
    const nobody = await makeFriend(viewer, "nobody");
    await showTo(everyone, "everyone");
    await showTo(friends, "friends");
    await showTo(sharing, "shared_spaces");
    await showTo(apart, "shared_spaces");
    await showTo(nobody, "nobody");
    for (const userId of [unset, everyone, friends, sharing, apart, nobody]) {
      await join(elsewhere, userId);
      await enter(elsewhere, userId);
    }
    await join(together, sharing);
    await join(together, nobody);

    expect(await seen(viewer)).toEqual({
      [unset]: "Xóm khác",
      [everyone]: "Xóm khác",
      [friends]: "Xóm khác",
      [sharing]: "Xóm khác",
    });
  });

  test("a private space keeps its name from a friend who is not a member", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const friend = await makeFriend(viewer, "friend");
    const secret = await openSpace(friend, "Xóm kín", "private");
    await enter(secret, friend);
    expect((await listOnlineFriends(deps, viewer)).items).toMatchObject([{ spaceId: null, spaceName: null }]);

    await join(secret, viewer);
    expect((await listOnlineFriends(deps, viewer)).items).toMatchObject([
      { spaceId: secret, spaceName: "Xóm kín" },
    ]);

    const other = await makeFriend(viewer, "other");
    const unlisted = await openSpace(other, "Xóm có link", "unlisted");
    await enter(unlisted, other);
    expect(await seen(viewer)).toEqual({ [friend]: "Xóm kín", [other]: "Xóm có link" });
  });

  test("a friend in several spaces appears once, in the latest one", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const friend = await makeFriend(viewer, "friend");
    const now = clock.now().getTime();
    const first = await openSpace(friend, "Xóm cũ", "public");
    const second = await openSpace(friend, "Xóm mới", "public");
    await enter(first, friend, { connectedAt: now - 60_000 });
    await enter(second, friend, { connectedAt: now });
    const { items } = await listOnlineFriends(deps, viewer);
    expect(items.map((item) => item.spaceName)).toEqual(["Xóm mới"]);
  });

  test("away and busy count as connected; an expired record does not", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const away = await makeFriend(viewer, "away");
    const busy = await makeFriend(viewer, "busy");
    const spaceId = await openSpace(away, "Nhà chung", "public");
    await join(spaceId, busy);
    await enter(spaceId, away, { state: "away" });
    await enter(spaceId, busy, { state: "busy" });
    expect(await seen(viewer)).toEqual({ [away]: "Nhà chung", [busy]: "Nhà chung" });
    clock.advance(90_000);
    expect(await seen(viewer)).toEqual({});
  });

  test("banned members, deleted spaces and deleted users are left out", async () => {
    const viewer = await makeUser(deps.db, "viewer");
    const host = await makeUser(deps.db, "host");
    const banned = await makeFriend(viewer, "banned");
    const deleted = await makeFriend(viewer, "deleted");
    const closed = await makeFriend(viewer, "closed");
    const spaceId = await openSpace(host, "Nhà chung", "public");
    const gone = await openSpace(closed, "Xóm đã xoá", "public");
    await join(spaceId, banned);
    await join(spaceId, deleted);
    await enter(spaceId, banned);
    await enter(spaceId, deleted);
    await enter(gone, closed);
    expect(Object.keys(await seen(viewer)).sort()).toEqual([banned, deleted, closed].sort());

    await deps.db.insert(schema.spaceBans).values({ spaceId, userId: banned, bannedBy: host });
    await deps.db.update(schema.users).set({ deletedAt: clock.now() }).where(eq(schema.users.id, deleted));
    await deps.db.update(schema.spaces).set({ deletedAt: clock.now() }).where(eq(schema.spaces.id, gone));
    expect(await seen(viewer)).toEqual({});
  });
});
