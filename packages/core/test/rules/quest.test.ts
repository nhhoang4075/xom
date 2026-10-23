import { describe, expect, test } from "bun:test";
import { questParticipants } from "#src/rules/quest.ts";

describe("nhiệm vụ xóm: người tham gia", () => {
  test("chỉ người có đóng góp > 0 là người tham gia", () => {
    expect(questParticipants({ an: 30, binh: 0, chi: -5, dung: 1 })).toEqual(["an", "dung"]);
  });
  test("không ai đóng góp thì không ai nhận thưởng", () => {
    expect(questParticipants({})).toEqual([]);
    expect(questParticipants(new Map())).toEqual([]);
    expect(questParticipants({ an: 0, binh: 0 })).toEqual([]);
  });
  test("mỗi người đóng góp > 0 nhận đủ phần thưởng của nhiệm vụ (không chia nhỏ theo số người)", () => {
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
  test("nhận Map và object, thứ tự ổn định", () => {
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
  test("số không hữu hạn không tính", () => {
    expect(questParticipants({ an: Number.NaN, binh: Number.POSITIVE_INFINITY, chi: 1 })).toEqual(["chi"]);
  });
});
