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
  test("3 people for 30 minutes: a gathering", () => {
    const g = detectGatherings([v("a", 0, 40), v("b", 5, 40), v("c", 10, 40)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.startedAt).toBe(10 * M);
    expect(g[0]!.endedAt).toBe(40 * M);
    expect(g[0]!.members.map((m) => m.userId).sort()).toEqual(["a", "b", "c"]);
    expect(g[0]!.ongoing).toBe(false);
  });
  test("29 minutes: not enough", () => {
    expect(detectGatherings([v("a", 0, 29), v("b", 0, 29), v("c", 0, 29)], 100 * M)).toEqual([]);
  });
  test("2 people: not enough", () => {
    expect(detectGatherings([v("a", 0, 60), v("b", 0, 60)], 100 * M)).toEqual([]);
  });
  test("one person with two visits is counted once", () => {
    expect(detectGatherings([v("a", 0, 60), v("a", 0, 60), v("b", 0, 60)], 100 * M)).toEqual([]);
  });
  test("a 1-minute drop does not break it", () => {
    const g = detectGatherings([v("a", 0, 15), v("a", 16, 40), v("b", 0, 40), v("c", 0, 40)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.endedAt - g[0]!.startedAt).toBe(40 * M);
  });
  test("a 5-minute absence splits it into two short parts", () => {
    expect(detectGatherings([v("a", 0, 20), v("a", 25, 45), v("b", 0, 45), v("c", 0, 45)], 100 * M)).toEqual(
      [],
    );
  });
  test("a person present for under 30 minutes is not counted", () => {
    const g = detectGatherings([v("a", 0, 60), v("b", 0, 60), v("c", 0, 60), v("d", 50, 60)], 100 * M);
    expect(g[0]!.members.map((m) => m.userId)).not.toContain("d");
  });
  test("rotating people still keep at least 3 people continuously", () => {
    const g = detectGatherings([v("a", 0, 60), v("b", 0, 60), v("c", 0, 30), v("d", 30, 60)], 100 * M);
    expect(g.length).toBe(1);
    expect(g[0]!.members.map((m) => m.userId).sort()).toEqual(["a", "b", "c", "d"]);
  });
  test("ongoing", () => {
    const g = detectGatherings([v("a", 0, null), v("b", 0, null), v("c", 0, null)], 45 * M);
    expect(g[0]!.ongoing).toBe(true);
    expect(g[0]!.endedAt).toBe(45 * M);
  });
  test("a gathering closes only after the full two-minute dip tolerance", () => {
    const visits = [v("a", 0, 30), v("b", 0, 30), v("c", 0, 30)];
    expect(detectGatherings(visits, 32 * M)[0]?.ongoing).toBe(true);
    expect(detectGatherings(visits, 32 * M + 1)[0]?.ongoing).toBe(false);
  });
  test("each zone is counted separately", () => {
    expect(
      detectGatherings([v("a", 0, 60, "z1"), v("b", 0, 60, "z1"), v("c", 0, 60, "z2")], 100 * M),
    ).toEqual([]);
  });
});
