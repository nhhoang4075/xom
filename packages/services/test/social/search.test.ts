import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq } from "drizzle-orm";
import { search } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("search");

async function space(name: string, visibility: "public" | "unlisted" | "private") {
  const ownerId = await makeUser(deps.db, "chu");
  const spaceId = await makeSpace(deps.db, ownerId);
  await deps.db.update(schema.spaces).set({ name, visibility }).where(eq(schema.spaces.id, spaceId));
  return spaceId;
}

async function user(displayName: string) {
  const userId = await makeUser(deps.db, "nguoi");
  const [row] = await deps.db
    .update(schema.users)
    .set({ displayName })
    .where(eq(schema.users.id, userId))
    .returning({ handle: schema.users.handle });
  return { userId, handle: row?.handle ?? "" };
}

const run = (q: string, extra: { kind?: "user" | "space" | "post"; limit?: number; cursor?: string } = {}) =>
  search(deps, { q, limit: 20, ...extra });

const idsOf = (items: Awaited<ReturnType<typeof run>>["items"]) =>
  items.map((item) => (item.kind === "user" ? item.user.userId : item.kind === "space" ? item.spaceId : ""));

describe("search", () => {
  test("finds people by display name or @handle, whatever the letter case", async () => {
    const lan = await user("Lan Tìm Kiếm");
    expect(idsOf((await run("lan tìm")).items)).toEqual([lan.userId]);
    expect(idsOf((await run(`@${lan.handle.toUpperCase()}`)).items)).toEqual([lan.userId]);
  });

  test("deleted accounts are not found", async () => {
    const gone = await user("Người Đã Rời");
    await deps.db.update(schema.users).set({ deletedAt: new Date() }).where(eq(schema.users.id, gone.userId));
    expect((await run("Đã Rời")).items).toEqual([]);
  });

  test("accounts pending deletion are not found", async () => {
    const pending = await user("Người Chờ Xoá");
    await deps.db
      .update(schema.users)
      .set({ deletionRequestedAt: new Date() })
      .where(eq(schema.users.id, pending.userId));
    expect((await run("Chờ Xoá")).items).toEqual([]);
  });

  test("only public xóm appear, with their member count", async () => {
    const open = await space("CLB Cờ vua công khai", "public");
    await space("CLB Cờ vua ẩn", "unlisted");
    await space("CLB Cờ vua riêng", "private");
    const { items } = await run("clb cờ vua");
    expect(items).toEqual([
      { kind: "space", spaceId: open, name: "CLB Cờ vua công khai", slug: null, memberCount: 1 },
    ]);
  });

  test("a deleted xóm is not found", async () => {
    const dead = await space("Xóm Đã Giải Tán", "public");
    await deps.db.update(schema.spaces).set({ deletedAt: new Date() }).where(eq(schema.spaces.id, dead));
    expect((await run("Giải Tán")).items).toEqual([]);
  });

  test("kind narrows the results, and posts are not searched yet", async () => {
    const person = await user("Bóng Bàn");
    const room = await space("Hội Bóng Bàn", "public");
    expect(idsOf((await run("bóng bàn", { kind: "user" })).items)).toEqual([person.userId]);
    expect(idsOf((await run("bóng bàn", { kind: "space" })).items)).toEqual([room]);
    expect((await run("bóng bàn", { kind: "post" })).items).toEqual([]);
  });

  test("% and _ are plain characters and a lone @ finds nothing", async () => {
    await user("Trần Phần Trăm");
    expect((await run("%")).items).toEqual([]);
    expect((await run("Tr_n")).items).toEqual([]);
    expect((await run("@")).items).toEqual([]);
  });

  test("pages through people and xóm together without repeating", async () => {
    const expected = [
      (await user("Vườn Rau 1")).userId,
      await space("Vườn Rau 2", "public"),
      (await user("Vườn Rau 3")).userId,
      await space("Vườn Rau 4", "public"),
      (await user("Vườn Rau 5")).userId,
    ];
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await run("vườn rau", { limit: 2, ...(cursor ? { cursor } : {}) });
      expect(page.items.length).toBeLessThanOrEqual(2);
      seen.push(...idsOf(page.items));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual([...expected].reverse());
  });
});
