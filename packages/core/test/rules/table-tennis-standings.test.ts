import { expect, test } from "bun:test";
import { rankTableTennis } from "#src/rules/table-tennis-standings.ts";

const match = (winnerId: string, loserId: string) => ({ winnerId, loserId });

test("players rank by wins, then by win rate", () => {
  const ranked = rankTableTennis([match("a", "b"), match("a", "b"), match("c", "a"), match("b", "d")]);
  expect(ranked).toEqual([
    { userId: "a", wins: 2, losses: 1 },
    { userId: "c", wins: 1, losses: 0 },
    { userId: "b", wins: 1, losses: 2 },
    { userId: "d", wins: 0, losses: 1 },
  ]);
});

test("no matches give an empty table", () => {
  expect(rankTableTennis([])).toEqual([]);
});
