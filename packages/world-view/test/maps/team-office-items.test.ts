import { describe, expect, test } from "bun:test";
import { TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import {
  buildTeamOfficeItems,
  type ExportedItem,
  type TeamOfficeItemsExport,
} from "#src/maps/build-team-office-items.ts";
import type { TeamOfficeLayout } from "#src/maps/build-team-office-render.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { ITEM_GROUPS, type ItemKind } from "#src/maps/render-map.ts";
import teamOffice from "#src/maps/team-office.render.json" with { type: "json" };
import { spaceItemArtOf } from "#src/scene/space-item-art.ts";

const designDir = `${import.meta.dir}/../../../../design`;
const layout = (await Bun.file(
  `${designDir}/world-layout.team_office.compact.json`,
).json()) as TeamOfficeLayout;
const exported = (await Bun.file(
  `${designDir}/collision-export.team_office.json`,
).json()) as TeamOfficeItemsExport;
const drawnItems = exported.items.filter((item) => !item.virtual);
const map = teamOffice as unknown as RenderMap;
const kindOf = (key: string) => map.itemKinds.find((k) => k.key === key) as ItemKind;

describe("team_office items in the render map", () => {
  test("one render item per item of the design export, one kind per distinct key", () => {
    expect(map.items.length).toBe(drawnItems.length);
    expect(map.itemKinds.length).toBe(new Set(drawnItems.map((i) => i.key)).size);
    expect(map.items.map((i) => i.key)).toEqual(drawnItems.map((i) => i.key));
  });

  test("every piece of the design export is in the recipe of its item", () => {
    const exportedPieces = drawnItems.reduce((sum, i) => sum + i.pieces.length, 0);
    const recipePieces = map.items.reduce((sum, i) => sum + (kindOf(i.key).states[0]?.pieces.length ?? 0), 0);
    expect(recipePieces).toBe(exportedPieces);
  });

  test("every item has a depth group, a placement and a sprite recipe with pieces in every state", () => {
    for (const item of map.items) {
      expect(ITEM_GROUPS).toContain(item.group);
      expect(["floor", "wall"]).toContain(item.placement);
      const kind = kindOf(item.key);
      expect(kind).toBeDefined();
      expect(kind.states.length).toBeGreaterThan(0);
      expect(kind.frame.w).toBeGreaterThan(0);
      expect(kind.frame.h).toBeGreaterThan(0);
      for (const state of kind.states) expect(state.pieces.length).toBeGreaterThan(0);
    }
  });

  test("the anchor is the item bottom-left of the design export", () => {
    drawnItems.forEach((entry, i) => {
      expect([map.items[i]?.x, map.items[i]?.y]).toEqual([entry.at.x, entry.at.y]);
    });
  });

  test("the sort line is the anchor y minus the exported sortY, raised only for items on top of others", () => {
    drawnItems.forEach((entry, i) => {
      const item = map.items[i];
      if (!item || item.layer > 0) return;
      expect(item.sortY).toBe(entry.at.y - (entry.sortY as number));
    });
    for (const item of map.items.filter((i) => i.layer > 0)) {
      const entry = drawnItems[map.items.indexOf(item)] as ExportedItem;
      expect(item.sortY).toBeGreaterThanOrEqual(entry.at.y - (entry.sortY as number));
    }
  });

  test("items on top of another item (layer 1) are not drawn under an item they overlap", () => {
    const boxOf = (entry: ExportedItem) => {
      const xs = entry.pieces.flatMap((p) => [entry.at.x + p.dx, entry.at.x + p.dx + p.w * 2]);
      const ys = entry.pieces.flatMap((p) => [entry.at.y - p.dy, entry.at.y - p.dy - p.h * 2]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const overlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
      a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    map.items.forEach((item, index) => {
      if (item.layer === 0) return;
      const box = boxOf(drawnItems[index] as ExportedItem);
      map.items.forEach((other, otherIndex) => {
        if (other.layer >= item.layer) return;
        if (!overlap(box, boxOf(drawnItems[otherIndex] as ExportedItem))) return;
        expect(item.sortY).toBeGreaterThanOrEqual(other.sortY);
      });
    });
  });

  test("wall-hung items have no floor collider, as the spec requires", () => {
    const hung = map.items.filter((i) => i.placement === "wall");
    expect(hung.length).toBeGreaterThan(0);
    for (const item of hung) {
      const entry = drawnItems[map.items.indexOf(item)] as ExportedItem;
      expect(entry.colliders.default).toEqual([]);
      expect(item.group).toBe("wall-decor");
    }
  });

  test("a wall-hung item reaches down to a wall cell or to the face row under a wall cell of the layout", () => {
    const isWall = (x: number, y: number) => layout.walls[y]?.[x] === "#";
    for (const item of map.items.filter((i) => i.placement === "wall")) {
      const { tx, ty, tw } = item.footprint;
      const cells = Array.from({ length: tw }, (_, k) => tx + k);
      const onWallBand = (x: number, y: number) => isWall(x, y) || (!isWall(x, y) && isWall(x, y - 1));
      expect(cells.some((x) => [ty - 1, ty].some((y) => onWallBand(x, y)))).toBe(true);
    }
  });

  test("a sorted item is on the floor and every floor item is sorted", () => {
    for (const item of map.items) expect(item.group === "sorted").toBe(item.placement === "floor");
  });

  test("doors have a closed and an open frame, taken from the animated sheet", () => {
    const doors = map.items.filter((i) => i.doorKey !== undefined);
    expect(doors.map((d) => d.doorKey).sort()).toEqual(
      (TEAM_OFFICE_MAP_DATA.doors ?? []).map((d) => d.doorKey).sort(),
    );
    for (const door of doors) {
      const kind = kindOf(door.key);
      expect(kind.states.map((s) => s.name)).toEqual(["default", "open"]);
      const [closed, open] = kind.states.map((s) => s.pieces[0]);
      expect(closed?.sx).toBe(0);
      expect(open?.file).toBe(closed?.file);
      expect(open?.sx).toBeGreaterThan(0);
      expect((open?.sx ?? 0) % (open?.w ?? 1)).toBe(0);
    }
    const surgery = doors
      .map((d) => kindOf(d.key))
      .find((k) => k.states[0]?.pieces[0]?.file.endsWith("surgery_door.png"));
    expect(surgery?.states[1]?.pieces[0]?.sx).toBe(5 * 32);
  });

  test("every door kind animates frames 0 to open: sliding glass 6 (0 to 5), surgery 6 (0 to 5), vertical glass 4 (0 to 3)", () => {
    expect(kindOf("item_75").doorFrames).toBe(6);
    expect(kindOf("item_76").doorFrames).toBe(6);
    expect(kindOf("item_77").doorFrames).toBe(4);
    const nonDoors = map.itemKinds.filter((k) => !["item_75", "item_76", "item_77"].includes(k.key));
    for (const kind of nonDoors) expect(kind.doorFrames).toBeUndefined();
  });

  test("the sliding glass door ends at frame 5, whose picture equals the exported open frame 9", () => {
    const [closed, open] = kindOf("item_75").states.map((s) => s.pieces[0]);
    expect(closed?.sx).toBe(0);
    expect(open?.sx).toBe(5 * 32);
  });

  test("only free-standing floor items with a collider have a shadow, centred on the collider foot", () => {
    for (const item of map.items) {
      const entry = drawnItems[map.items.indexOf(item)] as ExportedItem;
      const shouldHave =
        entry.colliders.default.length > 0 && item.placement === "floor" && item.doorKey === undefined;
      expect(item.shadow !== undefined).toBe(shouldHave);
      if (item.shadow) {
        expect(item.shadow.w).toBeGreaterThan(0);
        expect(item.shadow.h).toBeGreaterThan(0);
        expect(item.shadow.y).toBeLessThanOrEqual(item.y);
      }
    }
    expect(map.items.filter((i) => i.shadow).length).toBeGreaterThan(0);
  });

  test("footprints cover the colliders: a 3-row collider table spans 3 rows", () => {
    const table = map.items.find((i) => i.key === "item_31");
    expect(table?.footprint.th).toBe(3);
    expect(table?.footprint.ty).toBe(9);
  });
});

describe("buildTeamOfficeItems", () => {
  const openLayout = { size: [10, 10] as const, walls: Array.from({ length: 10 }, () => ".".repeat(10)) };
  const piece = { f: "sheet.png", w: 32, h: 48, dx: 0, dy: 0 };
  const entry = (over: Partial<ExportedItem>): ExportedItem => ({
    key: "item_a",
    sortY: 0,
    at: { x: 160, y: 288 },
    pieces: [piece],
    colliders: { default: [] },
    interact: [],
    ...over,
  });

  test("a 4 x 2 table with a collider has a 4 x 2 footprint whose bottom row is the anchor row", () => {
    const table = entry({ colliders: { default: [{ type: "rect", x: 0, y: 0, w: 128, h: 64 }] } });
    const { items } = buildTeamOfficeItems(openLayout, { items: [table] });
    expect(items[0]?.footprint).toEqual({ tx: 5, ty: 8, tw: 4, th: 2 });
  });

  test("without an exported sortY the sort line is the bottom of the footprint", () => {
    const table = entry({
      sortY: undefined as unknown as number,
      colliders: { default: [{ type: "rect", x: 0, y: 0, w: 128, h: 64 }] },
    });
    const { items } = buildTeamOfficeItems(openLayout, { items: [table] });
    expect(items[0]?.sortY).toBe(9 * 32);
  });

  test("an item standing on a wall face is wall-hung, one on plain floor is not", () => {
    const walls = [...openLayout.walls];
    walls[3] = "#".repeat(10);
    const wallLayout = { size: openLayout.size, walls };
    const onFace = entry({ at: { x: 64, y: 160 } });
    const onFloor = entry({ at: { x: 64, y: 288 } });
    const { items } = buildTeamOfficeItems(wallLayout, { items: [onFace, onFloor] });
    expect(items.map((i) => i.placement)).toEqual(["wall", "floor"]);
    expect(items.map((i) => i.group)).toEqual(["wall-decor", "sorted"]);
  });

  test("two items with the same key must have the same sprite", () => {
    const other = entry({ pieces: [{ ...piece, sx: 16 }] });
    expect(() => buildTeamOfficeItems(openLayout, { items: [entry({}), other] })).toThrow();
  });

  test("a piece offset that is not a whole art pixel is an error", () => {
    const odd = entry({ pieces: [{ ...piece, dx: 3 }] });
    expect(() => buildTeamOfficeItems(openLayout, { items: [odd] })).toThrow();
  });

  test("an animated door sheet gets one frame per step from 0 to its open frame", () => {
    const door = entry({
      pieces: [{ ...piece, f: "x/animated_hospital_surgery_door.png", w: 32, h: 48, door: "door:x" }],
    });
    const { itemKinds } = buildTeamOfficeItems(openLayout, { items: [door] });
    expect(itemKinds[0]?.doorFrames).toBe(6);
    expect(itemKinds[0]?.states.map((s) => s.pieces[0]?.sx)).toEqual([0, 5 * 32]);
  });

  test("a door sheet without a known open frame is an error", () => {
    const door = entry({ pieces: [{ ...piece, f: "unknown_door.png", door: "door:x" }] });
    expect(() => buildTeamOfficeItems(openLayout, { items: [door] })).toThrow();
  });

  test("pieces are drawn by layer, then lower pieces over higher ones", () => {
    const stacked = entry({
      pieces: [
        { ...piece, w: 16, h: 16, dx: 0, dy: 32, z: 1 },
        { ...piece, w: 16, h: 16, dx: 0, dy: 0 },
        { ...piece, w: 16, h: 16, dx: 0, dy: 32 },
      ],
    });
    const { itemKinds } = buildTeamOfficeItems(openLayout, { items: [stacked] });
    expect((itemKinds[0]?.states[0]?.pieces ?? []).map((p) => [p.layer, p.lift])).toEqual([
      [0, 16],
      [0, 0],
      [1, 16],
    ]);
  });
});

describe("virtual radio item of the design export", () => {
  test("sits on its home tile and is lifted by the same amount the game draws", () => {
    const radio = exported.items.find((item) => item.key === "radio");
    const art = spaceItemArtOf("radio");
    expect(radio?.virtual).toBe(true);
    expect([radio?.at.x, radio?.at.y]).toEqual([4 * 32, (26 + 1) * 32]);
    expect(radio?.pieces[0]?.dy).toBe(art?.liftPx);
  });
});
