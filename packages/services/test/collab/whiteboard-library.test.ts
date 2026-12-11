import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import type { LibraryItem } from "@xom/protocol";
import { eq } from "drizzle-orm";
import { getWhiteboardLibrary, updateWhiteboardLibrary } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("collab_library");

const item = (id: string): LibraryItem => ({
  id,
  status: "unpublished",
  created: 1,
  elements: [{ type: "rectangle", id: `${id}-el` }],
});

async function seed(role: "member" | "guest" | "admin" = "member") {
  const ownerId = await makeUser(deps.db, "owner");
  const spaceId = await makeSpace(deps.db, ownerId);
  const userId = await makeUser(deps.db, role);
  await deps.db.insert(schema.spaceMembers).values({ spaceId, userId, role });
  return { ownerId, spaceId, userId };
}

describe("getWhiteboardLibrary", () => {
  test("a xóm with no row returns an empty Library at version 0", async () => {
    const { ownerId, spaceId } = await seed();
    expect(await getWhiteboardLibrary(deps, ownerId, spaceId)).toEqual({
      items: [],
      version: 0,
      updatedAt: null,
    });
  });

  test("a guest may read", async () => {
    const { spaceId, userId } = await seed("guest");
    expect((await getWhiteboardLibrary(deps, userId, spaceId)).version).toBe(0);
  });

  test("a non-member: not_found in a private xóm, forbidden in a public one", async () => {
    const { spaceId } = await seed();
    const stranger = await makeUser(deps.db, "stranger");
    expect(await codeOf(getWhiteboardLibrary(deps, stranger, spaceId))).toBe("not_found");
    await deps.db.update(schema.spaces).set({ visibility: "public" }).where(eq(schema.spaces.id, spaceId));
    expect(await codeOf(getWhiteboardLibrary(deps, stranger, spaceId))).toBe("forbidden");
  });
});

describe("updateWhiteboardLibrary", () => {
  test("PUT at version 0 then GET returns the items at version 1", async () => {
    const { userId, spaceId } = await seed();
    clock.advance(1000);
    const put = await updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("a")], baseVersion: 0 });
    expect(put.version).toBe(1);
    expect(put.items).toEqual([item("a")]);
    expect(put.updatedAt).toBe(clock.now().toISOString());
    expect(await getWhiteboardLibrary(deps, userId, spaceId)).toEqual(put);
    const [row] = await deps.db
      .select()
      .from(schema.whiteboardLibraries)
      .where(eq(schema.whiteboardLibraries.spaceId, spaceId));
    expect(row?.updatedBy).toBe(userId);
  });

  test("owner and admin may write", async () => {
    const { ownerId, spaceId } = await seed("admin");
    const first = await updateWhiteboardLibrary(deps, ownerId, spaceId, {
      items: [item("a")],
      baseVersion: 0,
    });
    expect(first.version).toBe(1);
    const [admin] = await deps.db
      .select({ userId: schema.spaceMembers.userId })
      .from(schema.spaceMembers)
      .where(eq(schema.spaceMembers.role, "admin"));
    const second = await updateWhiteboardLibrary(deps, admin!.userId, spaceId, {
      items: [item("a"), item("b")],
      baseVersion: 1,
    });
    expect(second.version).toBe(2);
  });

  test("a stale baseVersion answers conflict and changes nothing", async () => {
    const { userId, spaceId } = await seed();
    await updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("a")], baseVersion: 0 });
    await updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("a"), item("b")], baseVersion: 1 });
    const before = await getWhiteboardLibrary(deps, userId, spaceId);
    expect(
      await codeOf(updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("z")], baseVersion: 1 })),
    ).toBe("conflict");
    expect(
      await codeOf(updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("z")], baseVersion: 0 })),
    ).toBe("conflict");
    expect(
      await codeOf(updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("z")], baseVersion: 9 })),
    ).toBe("conflict");
    expect(await getWhiteboardLibrary(deps, userId, spaceId)).toEqual(before);
    expect(before.version).toBe(2);
  });

  test("a baseVersion above 0 on a xóm with no row is a conflict", async () => {
    const { userId, spaceId } = await seed();
    expect(await codeOf(updateWhiteboardLibrary(deps, userId, spaceId, { items: [], baseVersion: 1 }))).toBe(
      "conflict",
    );
  });

  test("two concurrent writers with the same baseVersion: exactly one wins", async () => {
    const { userId, spaceId } = await seed();
    const race = async (baseVersion: number) => {
      const results = await Promise.allSettled(
        ["x", "y", "z", "w"].map((id) =>
          updateWhiteboardLibrary(deps, userId, spaceId, { items: [item(id)], baseVersion }),
        ),
      );
      return results.filter((r) => r.status === "fulfilled").length;
    };
    expect(await race(0)).toBe(1);
    expect(await race(1)).toBe(1);
    expect((await getWhiteboardLibrary(deps, userId, spaceId)).version).toBe(2);
  });

  test("a guest gets forbidden", async () => {
    const { userId, spaceId } = await seed("guest");
    expect(await codeOf(updateWhiteboardLibrary(deps, userId, spaceId, { items: [], baseVersion: 0 }))).toBe(
      "forbidden",
    );
    expect((await getWhiteboardLibrary(deps, userId, spaceId)).version).toBe(0);
  });

  test("a non-member: not_found in a private xóm, forbidden in a public one", async () => {
    const { spaceId } = await seed();
    const stranger = await makeUser(deps.db, "stranger");
    expect(
      await codeOf(updateWhiteboardLibrary(deps, stranger, spaceId, { items: [], baseVersion: 0 })),
    ).toBe("not_found");
    await deps.db.update(schema.spaces).set({ visibility: "public" }).where(eq(schema.spaces.id, spaceId));
    expect(
      await codeOf(updateWhiteboardLibrary(deps, stranger, spaceId, { items: [], baseVersion: 0 })),
    ).toBe("forbidden");
  });

  test("deleting the xóm removes the row", async () => {
    const { userId, spaceId } = await seed();
    await updateWhiteboardLibrary(deps, userId, spaceId, { items: [item("a")], baseVersion: 0 });
    await deps.db.delete(schema.spaces).where(eq(schema.spaces.id, spaceId));
    const rows = await deps.db
      .select()
      .from(schema.whiteboardLibraries)
      .where(eq(schema.whiteboardLibraries.spaceId, spaceId));
    expect(rows).toEqual([]);
  });
});
