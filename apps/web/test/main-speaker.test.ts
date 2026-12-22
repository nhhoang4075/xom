import { expect, test } from "bun:test";
import {
  MAIN_SPEAKER_HOLD_MS,
  pickMainSpeaker,
  STRIP_SLOTS,
  stripLayout,
} from "#src/lib/recording/main-speaker.ts";

test("the first speaker takes the main frame at once", () => {
  expect(pickMainSpeaker({ mainId: null, candidate: null }, ["a", "b"], 0).mainId).toBe("a");
});

test("another voice must stay the loudest for the hold time before it takes over", () => {
  let state = pickMainSpeaker({ mainId: "a", candidate: null }, ["b", "a"], 1000);
  expect(state.mainId).toBe("a");
  state = pickMainSpeaker(state, ["b", "a"], 1000 + MAIN_SPEAKER_HOLD_MS - 1);
  expect(state.mainId).toBe("a");
  state = pickMainSpeaker(state, ["b", "a"], 1000 + MAIN_SPEAKER_HOLD_MS);
  expect(state.mainId).toBe("b");
});

test("a short interruption resets the candidate and silence keeps the current speaker", () => {
  let state = pickMainSpeaker({ mainId: "a", candidate: null }, ["b"], 0);
  state = pickMainSpeaker(state, ["a"], 500);
  expect(state.candidate).toBeNull();
  state = pickMainSpeaker(state, [], 9000);
  expect(state.mainId).toBe("a");
});

test("the strip shows speakers first and folds the rest into one counter tile", () => {
  const people = ["a", "b", "c", "d", "e", "f", "g"].map((userId) => ({ userId }));
  const result = stripLayout(people, new Set(["f"]));
  expect(result.shown.length).toBe(STRIP_SLOTS - 1);
  expect(result.shown[0]?.userId).toBe("f");
  expect(result.hidden).toBe(people.length - (STRIP_SLOTS - 1));
  expect(stripLayout(people.slice(0, STRIP_SLOTS), new Set()).hidden).toBe(0);
});
