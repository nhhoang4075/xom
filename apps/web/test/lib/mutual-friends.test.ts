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
