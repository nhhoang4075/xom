export const DEPTH = {
  floor: 0,
  floorDecor: 1,
  shadows: 2,
  walls: 3,
  indicators: 200000,
} as const;

export function worldDepth(x: number, y: number): number {
  return 1000 + y + x / 100000;
}
