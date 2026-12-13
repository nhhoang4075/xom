import { expect, test } from "bun:test";
import { reanchorRadioPlaylist } from "#src/rules/radio-playlist.ts";

const builtIn = { key: "default", durationMs: 10_000 };
const first = { key: "first", durationMs: 20_000 };
const second = { key: "second", durationMs: 30_000 };

test("preserves the live track and offset after walking the new order", () => {
  expect(
    reanchorRadioPlaylist([builtIn, first, second], [builtIn, second, first], 1_000_000, 1_015_000),
  ).toBe(970_000);
  expect(
    reanchorRadioPlaylist([builtIn, first, second], [builtIn, second, first], 1_000_000, 1_075_000),
  ).toBe(1_030_000);
});

test("advances to the next remaining track after removal, wrapping to the built-in track", () => {
  expect(reanchorRadioPlaylist([builtIn, first, second], [builtIn, second], 1_000_000, 1_015_000)).toBe(
    1_005_000,
  );
  expect(reanchorRadioPlaylist([builtIn, first, second], [builtIn, first], 1_000_000, 1_035_000)).toBe(
    1_035_000,
  );
});

test("preserves a stopped session and starts the default for an invalid prior playlist", () => {
  expect(reanchorRadioPlaylist([builtIn], [builtIn, first], null, 1000)).toBeNull();
  expect(reanchorRadioPlaylist([], [builtIn, first], 0, 1000)).toBe(1000);
});
