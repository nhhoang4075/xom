import { describe, expect, test } from "bun:test";
import {
  GRID_PAGE_SIZE,
  gridColumns,
  gridRows,
  pageCount,
  pageOf,
  pinSpeaker,
  shareToShow,
  spotlightOf,
  stripTiles,
} from "#src/lib/media/video-grid.ts";

const people = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: i, speaking: false, self: i === 0 }));

describe("video grid layout", () => {
  test("columns follow the spec: 1, 2, 2x2, 3x2, 3x3", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(gridColumns)).toEqual([1, 2, 2, 2, 3, 3, 3, 3, 3]);
    expect([1, 2, 3, 4, 5, 6, 7, 9].map((n) => gridRows(n, gridColumns(n)))).toEqual([
      1, 1, 2, 2, 2, 2, 3, 3,
    ]);
  });

  test("pages hold nine tiles", () => {
    expect(pageCount(9, GRID_PAGE_SIZE)).toBe(1);
    expect(pageCount(10, GRID_PAGE_SIZE)).toBe(2);
    expect(pageCount(0, GRID_PAGE_SIZE)).toBe(1);
    expect(pageOf(people(12), 1, GRID_PAGE_SIZE).map((p) => p.id)).toEqual([9, 10, 11]);
    expect(pageOf(people(12), 5, GRID_PAGE_SIZE)).toHaveLength(3);
  });

  test("a speaker beyond the first page moves into its last slot, nobody else is lost", () => {
    const list = people(12).map((p) => ({ ...p, speaking: p.id === 10 }));
    const pinned = pinSpeaker(list, (p) => p.speaking, GRID_PAGE_SIZE);
    expect(pinned[GRID_PAGE_SIZE - 1]?.id).toBe(10);
    expect(pinned.map((p) => p.id).sort((a, b) => a - b)).toEqual(list.map((p) => p.id));
    const early = list.map((p) => ({ ...p, speaking: p.id === 3 }));
    expect(pinSpeaker(early, (p) => p.speaking, GRID_PAGE_SIZE)).toEqual(early);
  });

  test("the spotlight picks the speaker, else the first other person, else you", () => {
    const list = people(4).map((p) => ({ ...p, speaking: p.id === 2 }));
    expect(
      spotlightOf(
        list,
        (p) => p.speaking,
        (p) => p.self,
      )?.main.id,
    ).toBe(2);
    const quiet = people(4);
    expect(
      spotlightOf(
        quiet,
        (p) => p.speaking,
        (p) => p.self,
      )?.main.id,
    ).toBe(1);
    expect(
      spotlightOf(
        people(1),
        (p) => p.speaking,
        (p) => p.self,
      )?.main.id,
    ).toBe(0);
    expect(
      spotlightOf(
        [],
        () => false,
        () => false,
      ),
    ).toBeNull();
    expect(
      spotlightOf(
        quiet,
        (p) => p.speaking,
        (p) => p.self,
      )?.others.map((p) => p.id),
    ).toEqual([0, 2, 3]);
  });

  test("a pinned person is the main tile whoever speaks, and a missing pin falls back", () => {
    const list = people(4).map((p) => ({ ...p, speaking: p.id === 2 }));
    const pinned = spotlightOf(
      list,
      (p) => p.speaking,
      (p) => p.self,
      (p) => p.id === 0,
    );
    expect(pinned?.main.id).toBe(0);
    expect(pinned?.others.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(
      spotlightOf(
        list,
        (p) => p.speaking,
        (p) => p.self,
        (p) => p.id === 9,
      )?.main.id,
    ).toBe(2);
  });

  test("the enlarged share is the one that was clicked, or the first one when none was", () => {
    const shares = [
      { userId: "a", screenShareActive: false },
      { userId: "b", screenShareActive: true },
      { userId: "c", screenShareActive: true },
    ];
    expect(shareToShow(shares, "c")?.userId).toBe("c");
    expect(shareToShow(shares, null)?.userId).toBe("b");
    expect(shareToShow(shares, "a")?.userId).toBe("b");
    expect(shareToShow(shares.slice(0, 1), "a")).toBeNull();
  });

  test("strip tiles: shares take slots first, the cameras left out are counted as hidden", () => {
    const people = ["a", "b", "c", "d", "e", "f", "g"].map((userId, i) => ({
      userId,
      screenShareActive: i >= 5,
    }));
    const ids = (items: readonly { userId: string }[]) => items.map((p) => p.userId);
    const strip = stripTiles(people, 5);
    expect(ids(strip.shares)).toEqual(["f", "g"]);
    expect(ids(strip.cameras)).toEqual(["a", "b", "c"]);
    expect(strip.hidden).toBe(4);
    expect(stripTiles(people.slice(0, 3), 5)).toEqual({ shares: [], cameras: people.slice(0, 3), hidden: 0 });
    const phone = stripTiles(people, 1);
    expect(ids(phone.shares)).toEqual(["f"]);
    expect(phone.cameras).toEqual([]);
    expect(phone.hidden).toBe(7);
  });
});
