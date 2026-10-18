import { describe, expect, test } from "bun:test";
import { detectGatherings } from "#src/rules/gathering.ts";

const M = 60_000;
const v = (userId: string, from: number, to: number | null, zoneId = "z1") => ({
  userId,
  zoneId,
  enteredAt: from * M,
  leftAt: to === null ? null : to * M,
});

describe("detectGatherings", () => {
  test("3 người 30 phút: có tụ họp", () => {
    const g = detectGatherings([v("a", 0, 40), v("b", 5, 40), v("c", 10, 40)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.startedAt).toBe(10 * M);
    expect(g[0]!.endedAt).toBe(40 * M);
    expect(g[0]!.members.map((m) => m.userId).sort()).toEqual(["a", "b", "c"]);
    expect(g[0]!.ongoing).toBe(false);
  });
  test("29 phút: không đủ", () => {
    expect(detectGatherings([v("a", 0, 29), v("b", 0, 29), v("c", 0, 29)], 100 * M)).toEqual([]);
  });
  test("2 người: không đủ", () => {
    expect(detectGatherings([v("a", 0, 60), v("b", 0, 60)], 100 * M)).toEqual([]);
  });
  test("cùng một người hai visit không đếm hai lần", () => {
    expect(detectGatherings([v("a", 0, 60), v("a", 0, 60), v("b", 0, 60)], 100 * M)).toEqual([]);
  });
  test("rớt mạng 1 phút không làm đứt", () => {
    const g = detectGatherings([v("a", 0, 15), v("a", 16, 40), v("b", 0, 40), v("c", 0, 40)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.endedAt - g[0]!.startedAt).toBe(40 * M);
  });
  test("vắng 5 phút làm đứt thành hai khúc ngắn", () => {
    expect(detectGatherings([v("a", 0, 20), v("a", 25, 45), v("b", 0, 45), v("c", 0, 45)], 100 * M)).toEqual(
      [],
    );
  });
  test("người có mặt < 30 phút không được tính", () => {
    const g = detectGatherings([v("a", 0, 60), v("b", 0, 60), v("c", 0, 60), v("d", 50, 60)], 100 * M);
    expect(g[0]!.members.map((m) => m.userId)).not.toContain("d");
  });
  test("luân phiên vẫn ≥ 3 người liên tục", () => {
    const g = detectGatherings([v("a", 0, 60), v("b", 0, 60), v("c", 0, 30), v("d", 30, 60)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.members.map((m) => m.userId).sort()).toEqual(["a", "b", "c", "d"]);
  });
  test("đang diễn ra", () => {
    const g = detectGatherings([v("a", 0, null), v("b", 0, null), v("c", 0, null)], 45 * M);
    expect(g[0]!.ongoing).toBe(true);
    expect(g[0]!.endedAt).toBe(45 * M);
  });
  test("mỗi zone tính riêng", () => {
    expect(
      detectGatherings([v("a", 0, 60, "z1"), v("b", 0, 60, "z1"), v("c", 0, 60, "z2")], 100 * M),
    ).toEqual([]);
  });
});
