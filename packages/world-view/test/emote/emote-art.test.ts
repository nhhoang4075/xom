import { describe, expect, test } from "bun:test";
import { EMOTE_ART_KEYS, isEmoteArtKey } from "#src/emote/emote-art.ts";

describe("emote art registry", () => {
  test("lists the six keys in the order of keys 1 to 6", () => {
    expect([...EMOTE_ART_KEYS]).toEqual(["wave", "heart", "laugh", "thumbs_up", "thumbs_down", "party"]);
  });
  test("accepts only registry keys", () => {
    expect(isEmoteArtKey("heart")).toBe(true);
    expect(isEmoteArtKey("not_a_key")).toBe(false);
    expect(isEmoteArtKey("constructor")).toBe(false);
  });
});
