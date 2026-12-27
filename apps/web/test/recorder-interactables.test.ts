import { describe, expect, test } from "bun:test";
import type { SpaceItem } from "@xom/protocol";
import { recorderInteractables } from "#src/lib/world/recorder-interactables.ts";

const recorder = {
  spaceItemId: "01a2b7b4-bc81-7ce1-b5c4-766d60a5b3c6",
  itemKey: "recorder",
  function: "recorder",
  tx: 12,
  ty: 5,
} as unknown as SpaceItem;

describe("recorderInteractables", () => {
  test("keys the interactable by the space item so repeated calls can be matched by key", () => {
    const first = recorderInteractables(recorder)[0];
    const second = recorderInteractables(recorder)[0];
    expect(first).not.toBe(second);
    expect(first?.interactableKey).toBe(recorder.spaceItemId);
    expect(second?.interactableKey).toBe(first?.interactableKey);
  });

  test("a stored recorder has no interactable", () => {
    expect(recorderInteractables({ ...recorder, tx: null, ty: null } as unknown as SpaceItem)).toEqual([]);
  });
});
