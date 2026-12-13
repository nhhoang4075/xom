import { describe, expect, test } from "bun:test";
import { messageDefByType } from "@xom/protocol/realtime";
import { EMOTE_KEYS, isEmoteKey } from "#src/rules/emote.ts";

describe("emote keys", () => {
  test("are the six keys of spec/13 §2 in the order of keys 1 to 6", () => {
    expect([...EMOTE_KEYS]).toEqual(["wave", "heart", "laugh", "thumbs_up", "thumbs_down", "party"]);
  });

  test("accept only listed keys", () => {
    for (const key of EMOTE_KEYS) expect(isEmoteKey(key)).toBe(true);
    for (const key of ["dance", "Wave", "", "wave ", "raise_hand", "clap"])
      expect(isEmoteKey(key)).toBe(false);
  });

  test("emote:send allows one emote per second (F-WLD-12)", () => {
    expect(messageDefByType.get("emote:send")?.rate).toEqual({ max: 1, perMs: 1000 });
  });
});
