import { describe, expect, test } from "bun:test";
import {
  buildTeamOfficeMap,
  buildTeamOfficeMapFrom,
  createMap,
  HITBOX_H,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  templateBuiltinItems,
} from "@xom/core/sim";
import { bindTemplateObjects, buildBuiltinItems, buildTeamOfficeData, itemTile } from "./team-office-data.ts";

const root = `${import.meta.dir}/..`;
const realLayout = await Bun.file(`${root}/design/world-layout.team_office.compact.json`).json();
const realExport = await Bun.file(`${root}/design/collision-export.team_office.json`).json();

const WIDTH = 30;
const HEIGHT = 16;
const STAGE = { x: 256, y: 96, w: 192, h: 96 };
const STAIRS = { x: 320, y: 192, w: 64, h: 64 };
const rect = (r: { x: number; y: number; w: number; h: number }) => ({ type: "rect" as const, ...r });

const layout = {
  size: [WIDTH, HEIGHT] as [number, number],
  walls: Array.from({ length: HEIGHT }, () => ".".repeat(WIDTH)),
  void: [
    { x: 0, y: 0, w: WIDTH, h: 1 },
    { x: 0, y: HEIGHT - 1, w: WIDTH, h: 1 },
    { x: 0, y: 0, w: 1, h: HEIGHT },
    { x: WIDTH - 1, y: 0, w: 1, h: HEIGHT },
  ],
  zones: [],
  areas: [],
  spawns: [{ x: 3, y: 12 }],
};

const tableItem = {
  key: "item_09",
  at: { x: 576, y: 288 },
  colliders: { default: [{ type: "rect", x: 0, y: 0, w: 32, h: 16 }] },
  interact: [{ type: "rect", x: -8, y: -8, w: 48, h: 40 }],
  pieces: [{}],
};

const plainExport = { hitbox: { w: 26, h: 14 }, walls: [], items: [{ ...tableItem }] };

const stageExport = {
  ...plainExport,
  items: [{ ...tableItem, elevation: 1 }],
  surfaces: [{ elevation: 1, shape: rect(STAGE), blocksGround: true }],
  stairs: [{ stairsKey: "stage-stairs", rect: STAIRS, lower: 0, upper: 1, upperEnd: "up" as const }],
};

const build = (exported: typeof plainExport) =>
  buildTeamOfficeMapFrom(
    buildTeamOfficeData(layout, exported) as Parameters<typeof buildTeamOfficeMapFrom>[0],
  );

describe("team_office data", () => {
  test("the real export produces the committed map data", () => {
    const data = buildTeamOfficeData(realLayout, realExport);
    const map = buildTeamOfficeMapFrom(data as Parameters<typeof buildTeamOfficeMapFrom>[0]);
    expect(map).toEqual(TEAM_OFFICE_MAP_DATA);
    expect(map).toEqual(buildTeamOfficeMap());
  });

  test("a plain export builds a map with no elevation fields", () => {
    const map = build(plainExport);
    expect(Object.keys(map)).not.toContain("surfaces");
    expect(Object.keys(map)).not.toContain("stairs");
    expect(map.obstacles).toEqual([{ shape: rect({ x: 576, y: 272, w: 32, h: 16 }) }]);
    expect(createMap(map).elevations).toEqual([0]);
  });
});

describe("team_office data with a stage, stairs and an elevated item (spec/12 §3.2)", () => {
  const map = build(stageExport);

  test("the surface, the stairs and the elevated item reach the map data", () => {
    expect(map.surfaces).toEqual([{ elevation: 1, shape: rect(STAGE) }]);
    expect(map.stairs).toEqual([
      { stairsKey: "stage-stairs", rect: STAIRS, lower: 0, upper: 1, upperEnd: "up" },
    ]);
    expect(map.obstacles).toContainEqual({ shape: rect({ x: 576, y: 272, w: 32, h: 16 }), elevation: 1 });
    expect(map.interactables).toEqual([
      {
        interactableKey: "item_09@576,288",
        function: "whiteboard",
        shapes: [rect({ x: 568, y: 256, w: 48, h: 40 })],
        elevation: 1,
      },
    ]);
  });

  test("a solid stage adds a ground obstacle with the same shape, a bridge does not", () => {
    expect(map.obstacles).toContainEqual({ shape: rect(STAGE) });
    const bridge = build({
      ...stageExport,
      surfaces: [{ elevation: 1, shape: rect(STAGE), blocksGround: false }],
    });
    expect(bridge.obstacles).not.toContainEqual({ shape: rect(STAGE) });
    expect(bridge.surfaces).toEqual([{ elevation: 1, shape: rect(STAGE) }]);
  });

  test("createMap accepts it and lists the elevations", () => {
    expect(createMap(map).elevations).toEqual([0, 1]);
  });

  test("a walker reaches the stage only through the stairs", () => {
    const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
    const sim = new SpaceSim({ spaceId: uid(900), map, newId: () => uid(901), random: () => 0.5 });
    const look = {
      body: { itemKey: "body_01" },
      outfit: { itemKey: "outfit_01", variant: "01" },
      hair: { itemKey: "hair_01", variant: "01" },
    };
    let now = 1_000_000;
    const join = (n: number, x: number, y: number) =>
      sim.join(
        { userId: uid(n), handle: "u", displayName: "U", look, role: "member", savedPosition: { x, y } },
        now,
      );
    const hold = (n: number, dx: number, dy: number, ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        sim.move(uid(n), { tick: sim.currentTick + 1, dx, dy }, now);
        now += TICK_MS;
        sim.tick(now);
      }
      const a = sim.avatarOf(uid(n));
      if (!a) throw new Error("avatar missing");
      return a;
    };

    join(2, 352, 320);
    const up = hold(2, 0, -1, 25);
    expect(up.elevation).toBe(1);
    expect(Math.abs(up.y - (STAGE.y + HITBOX_H))).toBeLessThanOrEqual(1);

    join(3, 200, 140);
    const side = hold(3, 1, 0, 20);
    expect(side.elevation).toBe(0);
    expect(side.x).toBeLessThan(STAGE.x);

    join(4, 290, 260);
    const front = hold(4, 0, -1, 15);
    expect(front.elevation).toBe(0);
    expect(front.y).toBeGreaterThan(STAGE.y + STAGE.h);
  });
});

describe("team_office data with a notched polygon stage (spec/12 §3.2)", () => {
  const POINTS: [number, number][] = [
    [256, 96],
    [448, 96],
    [448, 192],
    [384, 192],
    [384, 144],
    [320, 144],
    [320, 192],
    [256, 192],
  ];
  const POLY = { type: "poly" as const, points: POINTS };
  const LEFT_STAIRS = { x: 256, y: 190, w: 64, h: 64 };
  const polyExport = {
    ...plainExport,
    surfaces: [{ elevation: 1, shape: POLY, blocksGround: true }],
    stairs: [{ stairsKey: "poly-stairs", rect: LEFT_STAIRS, lower: 0, upper: 1, upperEnd: "up" as const }],
  };
  const map = buildTeamOfficeMapFrom(
    buildTeamOfficeData(layout, polyExport as never) as Parameters<typeof buildTeamOfficeMapFrom>[0],
  );

  test("the polygon reaches the map data unchanged and blocks the ground with the same polygon", () => {
    expect(map.surfaces).toEqual([{ elevation: 1, shape: POLY }]);
    expect(map.obstacles).toContainEqual({ shape: POLY });
    expect(createMap(map).elevations).toEqual([0, 1]);
  });

  test("walkers use the stairs onto the polygon and cannot enter the notch", () => {
    const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
    const sim = new SpaceSim({ spaceId: uid(900), map, newId: () => uid(901), random: () => 0.5 });
    const look = {
      body: { itemKey: "body_01" },
      outfit: { itemKey: "outfit_01", variant: "01" },
      hair: { itemKey: "hair_01", variant: "01" },
    };
    let now = 1_000_000;
    const join = (n: number, x: number, y: number) =>
      sim.join(
        { userId: uid(n), handle: "u", displayName: "U", look, role: "member", savedPosition: { x, y } },
        now,
      );
    const hold = (n: number, dx: number, dy: number, ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        sim.move(uid(n), { tick: sim.currentTick + 1, dx, dy }, now);
        now += TICK_MS;
        sim.tick(now);
      }
      const a = sim.avatarOf(uid(n));
      if (!a) throw new Error("avatar missing");
      return a;
    };

    join(2, 288, 320);
    const up = hold(2, 0, -1, 40);
    expect(up.elevation).toBe(1);
    expect(Math.abs(up.y - (96 + HITBOX_H))).toBeLessThanOrEqual(1);

    const right = hold(2, 1, 0, 80);
    expect(right.elevation).toBe(1);
    expect(right.x).toBeGreaterThan(420);
    const down = hold(2, 0, 1, 40);
    expect(down.elevation).toBe(1);
    expect(Math.abs(down.y - 192)).toBeLessThanOrEqual(1);
    const left = hold(2, -1, 0, 80);
    expect(left.elevation).toBe(1);
    expect(left.x).toBeGreaterThanOrEqual(384 + 13 - 1);

    join(3, 352, 320);
    const notch = hold(3, 0, -1, 60);
    expect(notch.elevation).toBe(0);
    expect(notch.y).toBeGreaterThanOrEqual(144 + HITBOX_H - 1);
    expect(notch.y).toBeLessThan(200);

    join(4, 420, 320);
    const rightLeg = hold(4, 0, -1, 60);
    expect(rightLeg.elevation).toBe(0);
    expect(rightLeg.y).toBeGreaterThan(192 + HITBOX_H - 1);
  });
});

describe("team_office built-in items (spec/12 §4.5)", () => {
  const zones = [{ key: "zone:meeting-a" }];
  const board = { name: "meeting-a-whiteboard", item: "whiteboard", tx: 7, ty: 3, zone: "meeting-a" };

  test("the real layout gives the committed built-in items", () => {
    expect(buildTeamOfficeData(realLayout, realExport).builtinItems).toEqual(
      templateBuiltinItems("team_office"),
    );
  });

  test("an item anchor is the bottom-left of its footprint: 32 px tiles, y down", () => {
    expect(itemTile({ x: 224, y: 128 })).toEqual({ tx: 7, ty: 3 });
    expect(itemTile({ x: 608, y: 128 })).toEqual({ tx: 19, ty: 3 });
  });

  test("only builtin catalog items, known zones and one entry per name are accepted", () => {
    expect(buildBuiltinItems({ zones, items: [board] })).toEqual([
      {
        templateObjectKey: "meeting-a-whiteboard",
        itemKey: "whiteboard",
        tx: 7,
        ty: 3,
        dir: "down",
        zoneKey: "meeting-a",
      },
    ]);
    expect(() => buildBuiltinItems({ zones, items: [{ ...board, item: "shelf" }] })).toThrow(
      "not a builtin catalog item",
    );
    expect(() => buildBuiltinItems({ zones, items: [{ ...board, zone: "garden" }] })).toThrow("unknown zone");
    expect(() => buildBuiltinItems({ zones, items: [board, board] })).toThrow("appears twice");
    expect(() => buildBuiltinItems({ zones, items: [{ ...board, dir: "north" }] })).toThrow("direction");
  });

  test("a drawn item with an interact area on the same tile carries the key; two candidates fail", () => {
    const items = buildBuiltinItems({ zones, items: [board] });
    const usable = { at: { x: 224, y: 128 }, interact: [rect({ x: 0, y: 0, w: 32, h: 32 })] };
    const decor = { at: { x: 224, y: 128 }, interact: [] };
    expect(bindTemplateObjects([usable, decor], items)).toEqual([
      { ...usable, templateObjectKey: "meeting-a-whiteboard" },
      decor,
    ]);
    expect(() => bindTemplateObjects([usable, usable], items)).toThrow("matches 2 drawn items");
  });
});
