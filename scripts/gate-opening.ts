import type { TileRect } from "@xom/core/sim/map";
import { type Box, boxOverlapsShape, type PlacedShape } from "@xom/core/sim/shapes";

const TILE = 32;
const FOOT_W = 26;
const FOOT_H = 14;
const PROBES = [4, 16, 28] as const;
const MAX_EXTRA_TILES = 2;

function tileBlockedEverywhere(shapes: readonly PlacedShape[], tx: number, ty: number, vertical: boolean) {
  return PROBES.every((offset) => {
    const cx = tx * TILE + (vertical ? TILE / 2 : offset);
    const bottom = ty * TILE + (vertical ? offset : TILE / 2 + FOOT_H / 2);
    const box: Box = { left: cx - FOOT_W / 2, right: cx + FOOT_W / 2, top: bottom - FOOT_H, bottom };
    return shapes.some((shape) => boxOverlapsShape(box, shape));
  });
}

export function extendGateThroughOpening(gate: TileRect, wallShapes: readonly PlacedShape[]): TileRect {
  const vertical = gate.th >= gate.tw;
  const open = (tx: number, ty: number) => !tileBlockedEverywhere(wallShapes, tx, ty, vertical);
  let { tx, ty, tw, th } = gate;
  const columns = (row: number) => Array.from({ length: tw }, (_, i) => tx + i).some((x) => open(x, row));
  const rowsOf = (column: number) =>
    Array.from({ length: th }, (_, i) => ty + i).some((y) => open(column, y));
  const limit = MAX_EXTRA_TILES + 1;
  const fail = () => {
    throw new Error(
      `gate at ${gate.tx},${gate.ty} would grow by more than ${MAX_EXTRA_TILES} tiles along the wall line; the wall around it has no solid tile`,
    );
  };
  let added = 0;
  if (vertical) {
    while (columns(ty - 1)) {
      ty -= 1;
      th += 1;
      if (++added >= limit) fail();
    }
    while (columns(ty + th)) {
      th += 1;
      if (++added >= limit) fail();
    }
  } else {
    while (rowsOf(tx - 1)) {
      tx -= 1;
      tw += 1;
      if (++added >= limit) fail();
    }
    while (rowsOf(tx + tw)) {
      tw += 1;
      if (++added >= limit) fail();
    }
  }
  return { tx, ty, tw, th };
}
