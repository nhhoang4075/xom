import { expect, test } from "bun:test";
import { controlRadio, radioPlayhead, reanchorRadioPlaylist } from "#src/rules/radio-playlist.ts";
import { radioState } from "#src/sim/coffee-radio.ts";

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

test("repeat one keeps its own offset across cycles, reordering and manual next", () => {
  const tracks = [builtIn, first, second];
  const start = 1_000_000;
  const state = controlRadio(radioState(true, start), tracks, start + 15_000, {
    action: "repeat",
    mode: "one",
  });
  if (!state?.startedAt) throw new Error("Missing repeat anchor");
  expect(state.repeatIndex).toBe(1);
  const now = start + 56_000;
  expect(radioPlayhead(tracks, state.startedAt, now, state.repeatIndex)).toMatchObject({
    index: 1,
    offsetMs: 6000,
  });
  expect(
    reanchorRadioPlaylist(tracks, [builtIn, second, first], state.startedAt, now, state.repeatIndex),
  ).toBe(now - 46_000);
  expect(controlRadio(state, tracks, now, { action: "next" })).toMatchObject({
    repeatIndex: 2,
    startedAt: now - 30_000,
  });
  expect(controlRadio(state, tracks, now, { action: "repeat", mode: "off" })).toMatchObject({
    startedAt: now - 16_000,
    endsAt: now + 44_000,
  });
});

test("seeking stays within the current track and repeat off never wraps manually", () => {
  const tracks = [builtIn, first];
  const now = 1_000_000;
  const state = radioState(true, now - 15_000);
  const seek = { action: "seek" as const, trackId: first.key, offsetMs: 12_000 };
  expect(controlRadio(state, tracks, now, seek)?.startedAt).toBe(now - 22_000);
  expect(controlRadio(state, tracks, now, { ...seek, trackId: builtIn.key })).toBeUndefined();
  expect(controlRadio(state, tracks, now, { ...seek, offsetMs: 20_000 })).toBeUndefined();
  expect(controlRadio({ ...state, repeatMode: "off" }, tracks, now, { action: "next" })).toBeUndefined();
  expect(controlRadio(state, tracks, now, { action: "next" })?.startedAt).toBe(now);
});

test("select starts the requested track, keeps repeat mode and ignores missing tracks", () => {
  const tracks = [builtIn, first, second];
  const now = 1_000_000;
  const stopped = radioState(false, now);
  const select = { action: "select" as const, trackId: second.key };
  expect(controlRadio(stopped, tracks, now, { ...select, trackId: "missing" })).toBeUndefined();
  const selected = controlRadio({ ...stopped, repeatMode: "one" }, tracks, now, select);
  expect(selected).toMatchObject({
    playing: true,
    startedAt: now - 30_000,
    repeatIndex: 2,
    repeatMode: "one",
  });
  if (!selected) throw new Error("Missing selected track");
  expect(controlRadio(selected, tracks, now + 5000, select)).toEqual(selected);
  expect(controlRadio(selected, tracks, now + 5000, { ...select, trackId: builtIn.key })).toMatchObject({
    startedAt: now + 5000,
    repeatIndex: 0,
  });
  expect(controlRadio({ ...stopped, repeatMode: "off" }, tracks, now, select)).toMatchObject({
    startedAt: now - 30_000,
    endsAt: now + 30_000,
    repeatMode: "off",
  });
});
