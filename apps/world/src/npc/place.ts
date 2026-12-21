import type { NpcPlace } from "@xom/core/ports/npc";
import {
  builtInDoorGates,
  canStand,
  coffeeRadioDrawnReach,
  coffeeRadioPosition,
  coffeeRadioReaches,
  findPath,
  GROUND_ELEVATION,
  PATH_NODE_PX,
  type PathPoint,
  pathContext,
  pointInShape,
  RADIO_INTERACTION_PX,
  type SpaceSim,
  shapeBounds,
  TILE_PX,
  zoneAtFoot,
} from "@xom/core/sim";
import type { NpcReply } from "@xom/protocol";
import { createNpcAccess } from "./access.ts";

const labels = {
  table_tennis: "Bàn bóng bàn",
  whiteboard: "Bảng trắng",
  cabinet: "Tủ tài liệu",
  radio: "Radio",
  lobby: "Sảnh",
};

export function findNpcPlace(
  sim: SpaceSim,
  userId: string,
  place: NpcPlace,
  now: number,
  busyZones: ReadonlySet<string> = new Set(),
  radioId?: string,
): NpcReply["place"] {
  const subject = sim.avatarOf(userId);
  if (!subject) return;
  const snapshot = sim.snapshot(userId, now);
  if (snapshot.self.role === "guest") return;
  const { map } = sim;
  const { entry, canVisit } = createNpcAccess(sim, () => now, busyZones, snapshot);
  const gates = builtInDoorGates(map, (_, id) => entry(id));
  const ctx = pathContext({ map, gates, subject, entry, now });
  const occupied = snapshot.avatars.filter((av) => av.userId !== userId);

  const choose = (name: string, points: PathPoint[]) => {
    let attempts = 0;
    for (const point of points) {
      const { x, y } = point;
      const elevation = map.topElevationAt(x, y - 1);
      if (!canVisit(point) || canStand(ctx, x, y, elevation) !== true) continue;
      if (occupied.some((av) => av.elevation === elevation && Math.hypot(av.x - x, av.y - y) < TILE_PX))
        continue;
      const end = findPath(ctx, subject, point)?.at(-1);
      if (end && end.x === x && end.y === y) return { name, x, y };
      if (++attempts >= 3) break;
    }
  };

  if (place === "lobby") {
    return choose(
      labels.lobby,
      map.spawns
        .map(({ tx, ty }) => ({ x: (tx + 0.5) * TILE_PX, y: (ty + 0.5) * TILE_PX }))
        .filter((p) => !zoneAtFoot(map, p.x, p.y)),
    );
  }

  if (place === "radio") {
    const radio = radioId
      ? sim.itemOf(radioId)
      : snapshot.spaceItems.find((item) => coffeeRadioPosition(item));
    const center = radio && coffeeRadioPosition(radio);
    if (!radio || !center) return;
    const drawn = coffeeRadioDrawnReach();
    const points = grid(
      { ...center, y: center.y + RADIO_INTERACTION_PX / 2 },
      RADIO_INTERACTION_PX,
      RADIO_INTERACTION_PX / 2,
      PATH_NODE_PX,
    );
    return choose(
      labels.radio,
      points.filter(({ x, y }) =>
        coffeeRadioReaches(
          radio,
          { x, y, zoneId: zoneAtFoot(map, x, y), elevation: map.topElevationAt(x, y - 1) },
          drawn,
        ),
      ),
    );
  }

  if (place === "table_tennis" || place === "cabinet" || place === "whiteboard") {
    for (const item of map.interactables) {
      if (item.function !== place) continue;
      for (const shape of item.shapes) {
        const { left, right, top, bottom } = shapeBounds(shape);
        const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
        const points = grid(center, (right - left) / 2, (bottom - top) / 2, PATH_NODE_PX);
        const result = choose(
          labels[place],
          points.filter(
            ({ x, y }) =>
              zoneAtFoot(map, x, y) !== null &&
              pointInShape(shape, x, y - 1) &&
              map.topElevationAt(x, y - 1) === (item.elevation ?? GROUND_ELEVATION),
          ),
        );
        if (result) return result;
      }
    }
    return;
  }

  const zone = map.zones.find((zone) => zone.mapKey === place);
  if (!zone || !entry(zone.zoneId).allow) return;
  const { tx, ty, tw, th } = zone.rect;
  const center = { x: (tx + tw / 2) * TILE_PX, y: (ty + th / 2) * TILE_PX };
  const points = grid(center, (tw * TILE_PX) / 2, (th * TILE_PX) / 2, TILE_PX / 2);
  return choose(
    sim.zoneState(zone.zoneId)?.name ?? zone.name,
    points.filter((p) => zoneAtFoot(map, p.x, p.y) === zone.zoneId),
  );
}

function grid(center: PathPoint, halfWidth: number, halfHeight: number, step: number) {
  const points: PathPoint[] = [];
  const distance = (point: PathPoint) => (point.x - center.x) ** 2 + (point.y - center.y) ** 2;
  for (let x = center.x - halfWidth + step / 2; x < center.x + halfWidth; x += step)
    for (let y = center.y - halfHeight + step / 2; y < center.y + halfHeight; y += step)
      points.push({ x, y });
  return points.sort((a, b) => distance(a) - distance(b));
}
