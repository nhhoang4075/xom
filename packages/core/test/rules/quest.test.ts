import { describe, expect, test } from "bun:test";
import { questParticipants } from "#src/rules/quest.ts";

describe("space quest: participants", () => {
  test("only people with contribution > 0 participate", () => {
    expect(questParticipants({ an: 30, binh: 0, chi: -5, dung: 1 })).toEqual(["an", "dung"]);
  });
  test("if nobody contributes, nobody gets the reward", () => {
    expect(questParticipants({})).toEqual([]);
    expect(questParticipants(new Map())).toEqual([]);
    expect(questParticipants({ an: 0, binh: 0 })).toEqual([]);
  });
  test("each contributor above 0 gets the full quest reward (not split by head count)", () => {
    const rewardCoins = 200;
    const payouts = questParticipants({ an: 5, binh: 1, chi: 9 }).map((userId) => ({
      userId,
      coins: rewardCoins,
    }));
    expect(payouts).toEqual([
      { userId: "an", coins: 200 },
      { userId: "binh", coins: 200 },
      { userId: "chi", coins: 200 },
    ]);
  });
  test("accepts a Map and an object, stable order", () => {
    const a = questParticipants(
      new Map([
        ["zed", 2],
        ["amy", 1],
        ["mia", 0],
      ]),
    );
    expect(a).toEqual(["amy", "zed"]);
    expect(questParticipants({ zed: 2, amy: 1 })).toEqual(a);
  });
  test("non-finite numbers do not count", () => {
    expect(questParticipants({ an: Number.NaN, binh: Number.POSITIVE_INFINITY, chi: 1 })).toEqual(["chi"]);
  });
});
