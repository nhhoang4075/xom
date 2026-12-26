import { expect, test } from "bun:test";
import { mutualFriends } from "#src/lib/mutual-friends.ts";

test("friends are mutual user follows across all pages, not followed spaces", async () => {
  const user = (userId: string) => ({ userId, displayName: userId, handle: userId, photoKey: null });
  const result = await mutualFriends(
    async (cursor) =>
      cursor
        ? { items: [user("b"), user("c")], nextCursor: null }
        : { items: [user("a")], nextCursor: "next" },
    async (cursor) =>
      cursor
        ? { items: [{ targetKind: "user", targetId: "b" }], nextCursor: null }
        : {
            items: [
              { targetKind: "space", targetId: "a" },
              { targetKind: "user", targetId: "z" },
            ],
            nextCursor: "next",
          },
  );
  expect(result.map((row) => row.id)).toEqual(["b"]);
});

test("friends found before a later page fails are still reported", async () => {
  const user = (userId: string) => ({ userId, displayName: userId, handle: userId, photoKey: null });
  const reported: string[][] = [];
  const loading = mutualFriends(
    async (cursor) => {
      if (cursor) throw new Error("rate limited");
      return { items: [user("a")], nextCursor: "next" };
    },
    async () => ({ items: [{ targetKind: "user", targetId: "a" }], nextCursor: null }),
    (found) => {
      reported.push(found.map((row) => row.id));
      return true;
    },
  );
  await expect(loading).rejects.toThrow("rate limited");
  expect(reported.at(-1)).toEqual(["a"]);
});
