import type { MapObstacle } from "@xom/core/sim";

export function obstacleActive(obstacle: MapObstacle, isDoorOpen: (doorKey: string) => boolean): boolean {
  if (obstacle.doorKey === undefined || obstacle.when === undefined || obstacle.when === "always")
    return true;
  return (obstacle.when === "open") === isDoorOpen(obstacle.doorKey);
}
