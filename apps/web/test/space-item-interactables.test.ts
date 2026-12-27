import { describe, expect, test } from "bun:test";
import type { SpaceItem } from "@xom/protocol";
import { spaceItemInteractables } from "#src/lib/world/space-item-interactables.ts";

const placed = (itemKey: "recorder" | "note_board") =>
  ({
    spaceItemId: "01a2b7b4-bc81-7ce1-b5c4-766d60a5b3c6",
    itemKey,
    function: itemKey,
    tx: 12,
    ty: 5,
  }) as unknown as SpaceItem;

describe.each(["recorder", "note_board"] as const)("spaceItemInteractables of a %s", (itemKey) => {
  const item = placed(itemKey);

  test("keys the interactable by the space item so repeated calls can be matched by key", () => {
    const first = spaceItemInteractables(item)[0];
    const second = spaceItemInteractables(item)[0];
    expect(first).not.toBe(second);
    expect(first?.interactableKey).toBe(item.spaceItemId);
    expect(second?.interactableKey).toBe(first?.interactableKey);
  });

  test("a stored one has no interactable", () => {
    expect(spaceItemInteractables({ ...item, tx: null, ty: null } as unknown as SpaceItem)).toEqual([]);
  });
});
