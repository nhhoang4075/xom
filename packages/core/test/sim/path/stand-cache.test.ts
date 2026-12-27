import { describe, expect, spyOn, test } from "bun:test";
import {
  builtInDoorGates,
  createMap,
  type DoorZoneSubject,
  type EntryVerdict,
  findPath,
  type MapData,
  pathContext,
  planWalk,
  TILE_PX,
} from "#src/sim/index.ts";
import * as movement from "#src/sim/movement.ts";
import { StandCache, standStateKey } from "#src/sim/path/stand-cache.ts";

const WIDTH = 11;
const HEIGHT = 7;
const GAP = { tx: 5, ty: 3 };
const ZONE = "gap-zone";
const centre = (tx: number, ty: number) => ({ x: (tx + 0.5) * TILE_PX, y: (ty + 1) * TILE_PX - 4 });
const start = centre(2, GAP.ty);
const beyond = centre(8, GAP.ty);

const corridor = (unlocked: boolean): MapData => ({
  mapKey: "corridor",
  width: WIDTH,
  height: HEIGHT,
  rows: Array.from({ length: HEIGHT }, (_, ty) =>
    Array.from({ length: WIDTH }, (_, tx) => (tx === GAP.tx && ty !== GAP.ty ? "#" : ".")).join(""),
  ),
  zones: [
    {
      zoneId: ZONE,
      mapKey: "gap",
      name: "Gap",
      privacy: "private",
      mode: "talk",
      rect: { ...GAP, tw: 1, th: 1 },
    },
  ],
  areas: [
    { areaKey: "east", bounds: { tx: 10, ty: 0, tw: 1, th: 1 }, gates: [{ ...GAP, tw: 1, th: 1 }], unlocked },
  ],
  spawns: [{ tx: 2, ty: GAP.ty }],
  obstacles: [
    {
      shape: { type: "rect", x: GAP.tx * TILE_PX, y: GAP.ty * TILE_PX, w: TILE_PX, h: TILE_PX },
      doorKey: "gate",
      when: "closed",
    },
  ],
  doors: [{ doorKey: "gate", triggers: [], trigger: "press", areaKey: null, zoneKey: null }],
});

function world(unlocked = true) {
  const map = createMap(corridor(unlocked));
  map.setDoorOpen("gate", true);
  const state = { allowed: true };
  const entry = (): EntryVerdict => (state.allowed ? { allow: true } : { allow: false, reason: "private" });
  const context = (zoneId: string | null = null, elevation = 0) =>
    pathContext<DoorZoneSubject>({
      map,
      gates: builtInDoorGates(map, entry),
      subject: { ...start, zoneId, elevation },
      entry,
      now: 0,
    });
  const arrives = (ctx = context()) => {
    const end = findPath(ctx, start, beyond)?.at(-1);
    return end?.x === beyond.x && end.y === beyond.y;
  };
  return { map, state, context, arrives };
}

describe("a path reflects the state at the time of the search", () => {
  test("a door that closes and opens again", () => {
    const w = world();
    expect(w.arrives()).toBe(true);
    w.map.setDoorOpen("gate", false);
    expect(w.arrives()).toBe(false);
    w.map.setDoorOpen("gate", true);
    expect(w.arrives()).toBe(true);
  });

  test("an area that gets unlocked, also for a context made before", () => {
    const w = world(false);
    const ctx = w.context();
    expect(w.arrives(ctx)).toBe(false);
    w.map.unlockArea("east");
    expect(w.arrives(ctx)).toBe(true);
  });

  test("an item placed in the way and taken out again", () => {
    const w = world();
    const ctx = w.context();
    expect(w.arrives(ctx)).toBe(true);
    w.map.setPlacedShapes([
      { type: "rect", x: GAP.tx * TILE_PX, y: GAP.ty * TILE_PX, w: TILE_PX, h: TILE_PX },
    ]);
    expect(w.arrives(ctx)).toBe(false);
    w.map.setPlacedShapes([]);
    expect(w.arrives(ctx)).toBe(true);
  });

  test("a subject that loses access to a zone, also for a context made before", () => {
    const w = world();
    const ctx = w.context();
    expect(w.arrives(ctx)).toBe(true);
    w.state.allowed = false;
    expect(w.arrives(ctx)).toBe(false);
    expect(w.arrives()).toBe(false);
  });

  test("a walk admitted to a refusing zone leaves nothing behind for the next walk", () => {
    const w = world();
    w.state.allowed = false;
    expect(planWalk(w.context(), start, centre(GAP.tx, GAP.ty))?.refused).toBe(true);
    expect(w.arrives()).toBe(false);
  });

  test("a subject whose elevation changes: there is no floor to walk on above flat ground", () => {
    const w = world();
    expect(w.arrives(w.context(null, 0))).toBe(true);
    expect(findPath(w.context(null, 1), start, beyond)).toBeNull();
    expect(w.arrives(w.context(null, 0))).toBe(true);
  });
});

describe("standStateKey", () => {
  const layout = [0, 45, 29, 0];

  test("is equal for an unchanged state and differs for every input that changes", () => {
    const w = world(false);
    const key = () => standStateKey(w.context(), layout);
    const seen = [key()];
    expect(key()).toBe(seen[0] as string);
    w.map.setDoorOpen("gate", false);
    seen.push(key());
    w.map.unlockArea("east");
    seen.push(key());
    w.map.setPlacedShapes([{ type: "rect", x: 0, y: 0, w: TILE_PX, h: TILE_PX }]);
    seen.push(key());
    w.state.allowed = false;
    seen.push(key());
    seen.push(standStateKey(w.context(ZONE), layout));
    seen.push(standStateKey(w.context(), [1, 45, 29, 0, 1]));
    seen.push(standStateKey(world(false).context(), layout));
    expect(seen).not.toContain(null);
    expect(new Set(seen).size).toBe(seen.length);
  });

  test("a walk admitted to a refusing zone does not share the refused key", () => {
    const w = world();
    w.state.allowed = false;
    const admitted = w.context().admitting?.(ZONE);
    if (!admitted) throw new Error("admitting missing");
    expect(standStateKey(admitted, layout)).not.toBe(standStateKey(w.context(), layout));
  });

  test("is missing for a context that pathContext did not make", () => {
    const ctx = world().context();
    expect(standStateKey({ ...ctx }, layout)).toBeNull();
    ctx.map = { ...ctx.map, overlapsObstacle: () => true };
    expect(standStateKey(ctx, layout)).toBeNull();
  });
});

describe("reuse between searches", () => {
  test("a cell is computed once per key, and again after the key changes or is missing", () => {
    const ctx = world().context();
    const cache = new StandCache();
    const spy = spyOn(movement, "canStand");
    const read = (key: string | null) => {
      spy.mockClear();
      cache.open(16, key);
      cache.free(3, ctx, start.x, start.y, 0);
      cache.free(3, ctx, start.x, start.y, 0);
      return spy.mock.calls.length;
    };
    expect([read("a"), read("a"), read("b"), read(null), read(null)]).toEqual([1, 0, 1, 1, 1]);
    spy.mockRestore();
  });

  test("a second search of an unchanged state does not compute the lattice again", () => {
    const w = world();
    const spy = spyOn(movement, "canStand");
    const calls = (ctx = w.context()) => {
      spy.mockClear();
      findPath(ctx, start, centre(8, 1));
      return spy.mock.calls.length;
    };
    const cold = calls({ ...w.context() });
    const first = calls();
    const second = calls();
    const third = calls();
    spy.mockRestore();
    expect(first).toBe(cold);
    expect(second).toBeLessThan(first);
    expect(third).toBe(second);
  });

  test("repeated searches allocate no large arrays", () => {
    const w = world();
    findPath(w.context(), start, centre(8, 1));
    const originals = { Float64Array, Int32Array, Uint32Array, Uint8Array };
    let large = 0;
    for (const [name, Original] of Object.entries(originals))
      Reflect.set(
        globalThis,
        name,
        new Proxy(Original, {
          construct(target, args) {
            if (typeof args[0] === "number" && args[0] > 256) large++;
            return Reflect.construct(target, args);
          },
        }),
      );
    try {
      for (let i = 0; i < 5; i++) {
        findPath(w.context(), start, centre(8, 1));
        findPath({ ...w.context() }, start, centre(8, 5));
      }
    } finally {
      for (const [name, Original] of Object.entries(originals)) Reflect.set(globalThis, name, Original);
    }
    expect(large).toBe(0);
  });
});
