import { describe, expect, test } from "bun:test";
import { createMap, templateMap } from "@xom/core/sim";
import { PROTOCOL_VERSION, type ServerMessage, type SpaceItem } from "@xom/protocol";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";
const NOTE = "0198a000-0000-7000-8000-0000000000c1";

const noteBoard = (patch: Partial<SpaceItem> = {}): SpaceItem => ({
  spaceItemId: NOTE,
  itemKey: "note_board",
  function: "note_board",
  builtin: true,
  level: 1,
  tx: 22,
  ty: 4,
  dir: "down",
  zoneId: "zone-b",
  stored: false,
  placedBy: null,
  state: null,
  ...patch,
});

function modelAt(x: number, y: number, item: SpaceItem) {
  const model = new WorldModel();
  model.apply(
    {
      type: "space:snapshot",
      spaceId: "s",
      tick: 1,
      t: 1,
      protocolVersion: PROTOCOL_VERSION,
      self: { userId: ME, shortId: 1, role: "member", resumed: false, focusSession: null },
      avatars: [
        {
          userId: ME,
          shortId: 1,
          handle: "me",
          displayName: "Tôi",
          look: {
            body: { itemKey: "body_01" },
            outfit: { itemKey: "outfit_01", variant: "01" },
            hair: { itemKey: "hair_01", variant: "01" },
          },
          x,
          y,
          elevation: 0,
          dir: "up",
          moving: false,
          presence: { state: "online", activity: null },
          zoneId: null,
        },
      ],
      zones: [],
      areas: [],
      spaceItems: [item],
      activeMeetups: [],
      recorders: [],
      tableTennis: [],
    } as unknown as ServerMessage,
    1,
  );
  model.setMap(createMap(templateMap("team_office")));
  return model;
}

const opens = (model: WorldModel) =>
  model
    .nearbyInteractables(1)
    .filter(({ interactable }) => interactable.function === "note_board")
    .map(({ interactable }) => interactable.spaceItemId);

describe("note board on the map (F-COL-02)", () => {
  test("the built-in one is drawn, is not editable and opens from the floor in front of it", () => {
    const model = modelAt(23 * 32, 5 * 32, noteBoard());
    expect(opens(model)).toEqual([NOTE]);
    expect(model.spaceItemOf(NOTE)?.zoneId).toBe("zone-b");
    expect(model.placedPurchases.size).toBe(0);
    model.editingItems = true;
    expect(worldViewSource(model).spaceItems()).toEqual([
      { id: NOTE, itemKey: "note_board", tx: 22, ty: 4, editable: false, active: false },
    ]);
  });

  test("a bought one opens too, and none opens from across the room", () => {
    expect(opens(modelAt(23 * 32, 5 * 32, noteBoard({ builtin: false })))).toEqual([NOTE]);
    expect(opens(modelAt(17 * 32, 8 * 32, noteBoard()))).toEqual([]);
  });
});
