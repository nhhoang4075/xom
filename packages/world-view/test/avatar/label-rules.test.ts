import { describe, expect, test } from "bun:test";
import {
  BUBBLE_LIFETIME_MS,
  bubbleAlive,
  bubbleLines,
  bubbleText,
  bubbleVisible,
  HIDDEN_LABEL_TTL_MS,
  labelExpired,
  nameVisible,
  recBadgeVisible,
} from "#src/avatar/label-rules.ts";

const SHOWN = { showChatBubbles: true, showNamesAtMidZoom: true };
const bubble = { text: "Chào mọi người", at: 10_000 };

describe("chat bubble lifetime (spec/12 §6, spec/04 §9: 4 seconds)", () => {
  test("the lifetime is 4000 ms", () => {
    expect(BUBBLE_LIFETIME_MS).toBe(4000);
  });
  test("the bubble shows from the moment it arrives until 4 s later, not after", () => {
    expect(bubbleAlive(bubble, 10_000)).toBe(true);
    expect(bubbleAlive(bubble, 13_999)).toBe(true);
    expect(bubbleAlive(bubble, 14_000)).toBe(false);
  });
  test("no bubble and an empty text show nothing", () => {
    expect(bubbleAlive(null, 10_000)).toBe(false);
    expect(bubbleAlive({ text: "", at: 10_000 }, 10_000)).toBe(false);
  });
  test("a newer message restarts the 4 s", () => {
    const next = { text: "Tiếp", at: 13_500 };
    expect(bubbleAlive(next, 17_000)).toBe(true);
    expect(bubbleAlive(next, 17_500)).toBe(false);
  });
});

describe("level of detail (spec/12 §6)", () => {
  test("near: the bubble has up to 2 lines; mid: 1 line, shortened; far: hidden", () => {
    expect(bubbleLines("near")).toBe(3);
    expect(bubbleLines("mid")).toBe(1);
    expect(bubbleVisible("near", bubble, 11_000, SHOWN)).toBe(true);
    expect(bubbleVisible("mid", bubble, 11_000, SHOWN)).toBe(true);
    expect(bubbleVisible("far", bubble, 11_000, SHOWN)).toBe(false);
  });
  test("a long text is cut with an ellipsis, shorter at mid zoom, and line breaks are flattened", () => {
    const long = "a".repeat(300);
    expect(bubbleText(long, "near")).toHaveLength(120);
    expect(bubbleText(long, "near").endsWith("…")).toBe(true);
    expect(bubbleText(long, "mid")).toHaveLength(28);
    expect(bubbleText("một\n\nhai   ba", "near")).toBe("một hai ba");
    expect(bubbleText("ngắn", "mid")).toBe("ngắn");
  });
  test("names: everyone near; self and people in the same zone at mid; nobody far unless hovered", () => {
    const others = { isSelf: false, sameZone: false, hovered: false };
    expect(nameVisible("near", others, SHOWN)).toBe(true);
    expect(nameVisible("mid", others, SHOWN)).toBe(false);
    expect(nameVisible("mid", { ...others, sameZone: true }, SHOWN)).toBe(true);
    expect(nameVisible("mid", { ...others, isSelf: true }, SHOWN)).toBe(true);
    expect(nameVisible("far", { isSelf: true, sameZone: true, hovered: false }, SHOWN)).toBe(false);
    expect(nameVisible("far", { ...others, hovered: true }, SHOWN)).toBe(true);
  });
  test("chat bubbles turned off in the account settings show at no level (F-CHT-04)", () => {
    const display = { ...SHOWN, showChatBubbles: false };
    for (const level of ["near", "mid", "far"] as const)
      expect(bubbleVisible(level, bubble, 11_000, display)).toBe(false);
  });
  test("names turned off at mid zoom leave the near names and the far hover alone (F-ACC-04)", () => {
    const display = { ...SHOWN, showNamesAtMidZoom: false };
    const self = { isSelf: true, sameZone: true, hovered: false };
    expect(nameVisible("mid", self, display)).toBe(false);
    expect(nameVisible("mid", { ...self, isSelf: false }, display)).toBe(false);
    expect(nameVisible("near", self, display)).toBe(true);
    expect(nameVisible("far", { ...self, hovered: true }, display)).toBe(true);
  });
  test("a name hidden for long is dropped, a recently hidden one is kept", () => {
    expect(labelExpired(null, 99_999)).toBe(false);
    expect(labelExpired(1000, 1000 + HIDDEN_LABEL_TTL_MS - 1)).toBe(false);
    expect(labelExpired(1000, 1000 + HIDDEN_LABEL_TTL_MS)).toBe(true);
  });
});

test("the REC badge shows above everyone in a recorded zone except when zoomed far out", () => {
  expect(recBadgeVisible("near", true)).toBe(true);
  expect(recBadgeVisible("mid", true)).toBe(true);
  expect(recBadgeVisible("far", true)).toBe(false);
  expect(recBadgeVisible("near", false)).toBe(false);
});
