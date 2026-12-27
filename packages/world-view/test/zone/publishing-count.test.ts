import { describe, expect, test } from "bun:test";
import { publishingCountInZone } from "#src/zone/publishing-count.ts";

describe("publishingCountInZone (spec/12 §6)", () => {
  test("counts only avatars publishing media in the requested zone", () => {
    const avatars = [
      { zoneId: "meeting-a", publishing: true },
      { zoneId: "meeting-a", publishing: true },
      { zoneId: "meeting-a", publishing: true },
      { zoneId: "meeting-a", publishing: true },
      { zoneId: "meeting-a", publishing: false },
      { zoneId: "meeting-b", publishing: true },
      { zoneId: null, publishing: true },
    ];
    expect(publishingCountInZone("meeting-a", avatars)).toBe(4);
    expect(publishingCountInZone("meeting-b", avatars)).toBe(1);
  });
});
