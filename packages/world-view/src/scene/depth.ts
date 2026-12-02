/** Depth values (spec/12 §5). Pure: no Phaser import. */

/** Depth of each layer group. */
export const DEPTH = {
  floor: 0,
  floorDecor: 1,
  shadows: 2,
  walls: 3,
  /** Map indicators (names, bubbles, lock icons): always above the world, constant on-screen size. */
  indicators: 200000,
} as const;

/** Depth of a y-sorted world object whose foot (bottom) is at (`x`, `y`) in world px: `1000 + y`, ties broken by `x / 100000`. */
export function worldDepth(x: number, y: number): number {
  return 1000 + y + x / 100000;
}
