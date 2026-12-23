import { describe, expect, test } from "bun:test";
import type { Post } from "@xom/protocol";
import { countNewPosts, mapPost, prependPost, removePost, withReaction } from "#src/lib/feed.ts";

function post(postId: string, day: number): Post {
  return {
    postId,
    createdAt: `2026-12-${day}T00:00:00.000Z`,
    reactions: [],
    commentCount: 0,
  } as unknown as Post;
}

describe("feed cache", () => {
  test("adds, joins and takes back my reaction without touching others", () => {
    const added = withReaction([], "👍", true);
    expect(added).toEqual([{ emoji: "👍", count: 1, mine: true }]);
    expect(withReaction(added, "👍", true)).toBe(added);
    expect(withReaction([{ emoji: "👍", count: 2, mine: false }], "👍", true)).toEqual([
      { emoji: "👍", count: 3, mine: true },
    ]);
    expect(withReaction(added, "👍", false)).toEqual([]);
  });

  test("changes, removes and prepends posts across pages", () => {
    const data = {
      pageParams: [undefined, "c"],
      pages: [
        { items: [post("b", 12)], nextCursor: "c" },
        { items: [post("a", 11)], nextCursor: null },
      ],
    };
    const changed = mapPost(data, "a", (current) => ({ ...current, commentCount: 1 }));
    expect(changed.pages[1]?.items[0]?.commentCount).toBe(1);
    expect(removePost(data, "a").pages[1]?.items).toEqual([]);
    expect(prependPost(data, post("c", 13)).pages[0]?.items.map((item) => item.postId)).toEqual(["c", "b"]);
  });

  test("counts only posts newer than what is shown", () => {
    const shown = [post("b", 12), post("a", 11)];
    expect(countNewPosts(shown, [post("c", 13), post("b", 12), post("old", 10)])).toBe(1);
    expect(countNewPosts([], [post("c", 13)])).toBe(1);
  });
});
