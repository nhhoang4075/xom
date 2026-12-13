import type { MapData, MapStairs, MapSurface } from "#src/sim/index.ts";

export const STAGE = { x: 256, y: 96, w: 192, h: 96 } as const;
export const STAGE_STAIRS = { x: 320, y: 192, w: 64, h: 64 } as const;
export const DECK = { x: 576, y: 224, w: 192, h: 64 } as const;
export const BRIDGE_WEST = { x: 512, y: 224, w: 64, h: 64 } as const;
export const BRIDGE_EAST = { x: 768, y: 224, w: 64, h: 64 } as const;
export const LEDGE = { x: 448, y: 224, w: 64, h: 64 } as const;

const WIDTH = 30;
const HEIGHT = 16;

const rows = Array.from({ length: HEIGHT }, (_, ty) =>
  ty === 0 || ty === HEIGHT - 1 ? "#".repeat(WIDTH) : `#${".".repeat(WIDTH - 2)}#`,
);

const rect = (r: { x: number; y: number; w: number; h: number }) => ({ type: "rect" as const, ...r });

const surfaces: MapSurface[] = [
  { elevation: 1, shape: rect(STAGE) },
  { elevation: 1, shape: rect(DECK) },
];

const stairs: MapStairs[] = [
  { stairsKey: "stage-stairs", rect: STAGE_STAIRS, lower: 0, upper: 1, upperEnd: "up" },
  { stairsKey: "bridge-west", rect: BRIDGE_WEST, lower: 0, upper: 1, upperEnd: "right" },
  { stairsKey: "bridge-east", rect: BRIDGE_EAST, lower: 0, upper: 1, upperEnd: "left" },
];

export const ELEVATION_MAP: MapData = {
  mapKey: "elevation-test",
  width: WIDTH,
  height: HEIGHT,
  rows,
  zones: [],
  areas: [],
  spawns: [{ tx: 3, ty: 12 }],
  obstacles: [{ shape: rect(STAGE) }],
  surfaces,
  stairs,
  interactables: [
    { interactableKey: "deck-board", function: "whiteboard", shapes: [rect(DECK)], elevation: 1 },
    { interactableKey: "under-deck-cabinet", function: "cabinet", shapes: [rect(DECK)] },
  ],
};

export const ELEVATION_MAP_WITH_LEDGE: MapData = {
  ...ELEVATION_MAP,
  surfaces: [...surfaces, { elevation: 1, shape: rect(LEDGE) }],
};
